import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, seededDb, newUser, podId, expectCode } from './helpers';
import { TEST_PERSONAS as T } from './fixtures/seed';
import { can, canManageDept, canManagePod, canViewDept, loadActor, platformRole, roleLabels, workspaces, homePath, type Actor } from '@/server/authz';
import { addMember, archivePod, assignMentor, createPod, participantDirectory, podOperationalAnalytics, removeMember, transferMember } from '@/server/domain/pods';
import { createInvitation, grantOrgRole, revokeOrgRole, orgOverview, people } from '@/server/domain/organization';
import { addDepartmentMember, canCreatePersonalTask, createDepartmentTask, createPersonalTask, departmentOverview, deleteTask, getTask, myTasks, updateTaskStatus } from '@/server/domain/departments';
import { applyToProgram, createProgram, decideApplication } from '@/server/domain/programs';
import { searchInternal } from '@/server/domain/search';
import { provisionProfile } from '@/server/auth/provision';
import { archiveFeedback, feedbackForOps } from '@/server/domain/support';
import { buildNav } from '@/server/nav';
import type { Database } from '@/server/db/client';

const hrefs = (a: Actor) => buildNav(a).flatMap((g) => g.items.map((i) => i.href));

describe('organisation roles and department boundaries', () => {
  let db: Database;
  let ceo: Actor, cos: Actor, curator: Actor, admin: Actor, opsHead: Actor, mediaHead: Actor, eventsMember: Actor, mentor: Actor, participant: Actor;
  beforeAll(async () => {
    db = await seededDb();
    [ceo, cos, curator, admin, opsHead, mediaHead, eventsMember, mentor, participant] = await Promise.all(
      [T.ceo, T.chiefOfStaff, T.curator, T.platformAdmin, T.opsHead, T.mediaHead, T.eventsMember, T.mentor, T.participant].map((n) => actor(db, n)));
  }, 30000);
  afterAll(async () => { await db?.close(); });

  it('a Head manages only their own department', () => {
    expect(canManageDept(mediaHead, 'mass_media')).toBe(true);
    expect(canManageDept(mediaHead, 'events')).toBe(false);
    expect(canViewDept(mediaHead, 'events')).toBe(false);
    expect(canManageDept(eventsMember, 'events')).toBe(false);
    expect(canViewDept(eventsMember, 'events')).toBe(true);
    expect(homePath(mediaHead)).toBe('/app/departments/mass_media');
    expect(workspaces(mediaHead).some((w) => w.href === '/app/departments/mass_media')).toBe(true);
  });

  it('leadership sees every department; a participant sees none and no admin navigation', () => {
    for (const a of [ceo, cos]) {
      expect(canViewDept(a, 'partnerships')).toBe(true);
      expect(hrefs(a)).toContain('/app/org');
    }
    expect(canViewDept(curator, 'hr')).toBe(true);
    expect(canManageDept(curator, 'hr')).toBe(false);
    expect(canViewDept(participant, 'hr')).toBe(false);
    const nav = hrefs(participant);
    expect(nav).not.toContain('/app/org');
    expect(nav).not.toContain('/app/admin');
    expect(nav).not.toContain('/app/departments');
  });

  it('a Head cannot add people or tasks to another department', async () => {
    const outsider = await newUser(db, 'Будущий сотрудник');
    await expectCode(db.tx((q) => addDepartmentMember(q, mediaHead, 'events', { userId: outsider.id, role: 'staff', title: '' })), 'FORBIDDEN');
    await expectCode(db.tx((q) => createDepartmentTask(q, mediaHead, 'events', { title: 'Чужая задача' })), 'FORBIDDEN');
    await expectCode(departmentOverview(db, mediaHead, 'events'), 'FORBIDDEN');
    // A Head cannot appoint another Head, even in their own department.
    await expectCode(db.tx((q) => addDepartmentMember(q, mediaHead, 'mass_media', { userId: outsider.id, role: 'head', title: '' })), 'FORBIDDEN');
    await db.tx((q) => addDepartmentMember(q, mediaHead, 'mass_media', { userId: outsider.id, role: 'staff', title: 'SMM' }));
    expect((await loadActor(db, outsider.id))!.departments.map((d) => d.slug)).toEqual(['mass_media']);
  });

  it('RLS blocks a cross-department write even when the server check is bypassed', async () => {
    const [events] = await db.query(`select id from departments where slug = 'events'`);
    await expect(db.asUser(mediaHead.id, (q) => q.query(
      `insert into department_tasks (department_id, title, created_by) values ($1, 'Обход проверки', $2) returning id`, [events.id, mediaHead.id])))
      .rejects.toThrow();
    const [{ n }] = await db.query(`select count(*)::int as n from department_tasks where title = 'Обход проверки'`);
    expect(n).toBe(0);
  });

  it('task lifecycle: Head assigns, assignee moves status, assignee cannot delete', async () => {
    const opsMember = await newUser(db, 'Сотрудник Operations');
    await db.tx((q) => addDepartmentMember(q, opsHead, 'operations_programs', { userId: opsMember.id, role: 'staff', title: '' }));
    const member = (await loadActor(db, opsMember.id))!;
    const other = await db.tx((q) => createDepartmentTask(q, opsHead, 'operations_programs', { title: 'Задача без исполнителя' }));
    await expectCode(db.tx((q) => updateTaskStatus(q, member, other, 'done')), 'FORBIDDEN');
    const id = await db.tx((q) => createDepartmentTask(q, opsHead, 'operations_programs', { title: 'Подготовить расписание набора', priority: 'high', assigneeId: member.id }));
    await db.tx((q) => updateTaskStatus(q, member, id, 'in_progress'));
    expect((await getTask(db, member, id)).task.status).toBe('in_progress');
    await expectCode(db.tx((q) => deleteTask(q, member, id)), 'FORBIDDEN');
    await expectCode(getTask(db, mediaHead, id), 'FORBIDDEN');
    await db.tx((q) => deleteTask(q, opsHead, id));
    const [log] = await db.query(`select action from audit_logs where action = 'task.delete' and metadata->>'taskId' = $1`, [id]);
    expect(log).toBeTruthy();
  });

  it('Chief of Staff keeps personal tasks outside any department; department Heads cannot', async () => {
    expect(canCreatePersonalTask(cos)).toBe(true);
    expect(canCreatePersonalTask(mediaHead)).toBe(false);
    expect(canCreatePersonalTask(participant)).toBe(false);
    const id = await db.tx((q) => createPersonalTask(q, cos, { title: 'Свериться с департаментами', description: '', priority: 'high', dueDate: '' }));
    const { task, canManage, canUpdateStatus } = await getTask(db, cos, id);
    expect(task.department_id).toBeNull();
    expect(task.assignee_id).toBe(cos.id);
    expect(task.created_by).toBe(cos.id);
    expect(canManage && canUpdateStatus).toBe(true);
    expect((await myTasks(db, cos)).some((t) => t.id === id)).toBe(true);
    await db.tx((q) => updateTaskStatus(q, cos, id, 'done'));
    expect((await myTasks(db, cos)).some((t) => t.id === id)).toBe(false);
    await expectCode(db.tx((q) => createPersonalTask(q, mediaHead, { title: 'Чужая личная задача', description: '', priority: 'normal', dueDate: '' })), 'FORBIDDEN');
    await expectCode(getTask(db, mediaHead, id), 'FORBIDDEN');
  });

  it('roles: nobody grants a role to themselves; CEO cannot create a Platform Administrator', async () => {
    const target = await newUser(db, 'Кандидат в кураторы');
    await expectCode(db.tx((q) => grantOrgRole(q, ceo, { userId: ceo.id, role: 'curator' })), 'VALIDATION');
    await expectCode(db.tx((q) => grantOrgRole(q, ceo, { userId: target.id, role: 'platform_admin' })), 'FORBIDDEN');
    await expectCode(db.tx((q) => grantOrgRole(q, mediaHead, { userId: target.id, role: 'curator' })), 'FORBIDDEN');
    await expectCode(db.tx((q) => grantOrgRole(q, participant, { userId: participant.id, role: 'ceo' })), 'FORBIDDEN');
    await db.tx((q) => grantOrgRole(q, ceo, { userId: target.id, role: 'curator', permissions: ['org.overview'] }));
    const cur = (await loadActor(db, target.id))!;
    expect(cur.orgRoles).toContain('curator');
    expect(can(cur, 'org.overview')).toBe(true);
    expect(can(cur, 'departments.view_all')).toBe(false);
    const [row] = await db.query(`select id from organization_role_assignments where user_id = $1 and revoked_at is null`, [target.id]);
    await expectCode(db.tx((q) => revokeOrgRole(q, mediaHead, row.id)), 'FORBIDDEN');
    await db.tx((q) => revokeOrgRole(q, ceo, row.id));
    expect((await loadActor(db, target.id))!.orgRoles).not.toContain('curator');
  });

  it('invitations grant access only to a verified e-mail, once', async () => {
    const email = `invitee-${randomUUID().slice(0, 8)}@example.test`;
    await db.tx((q) => createInvitation(q, mediaHead, { email, departmentSlug: 'mass_media', departmentRole: 'staff', title: 'Дизайнер' }));
    await expectCode(db.tx((q) => createInvitation(q, mediaHead, { email: `x-${email}`, departmentSlug: 'events', departmentRole: 'staff' })), 'FORBIDDEN');
    await expectCode(db.tx((q) => createInvitation(q, mediaHead, { email: `y-${email}`, orgRole: 'ceo' })), 'FORBIDDEN');

    const authUserId = randomUUID();
    const base = { authUserId, name: 'Новый человек', avatarUrl: null, discordUserId: null, membership: null };
    // Same person, address not confirmed by Supabase: no access.
    const unverified = await db.tx((q) => provisionProfile(q, { ...base, verifiedEmail: null }));
    expect(unverified.acceptedInvitations).toBe(0);
    expect((await loadActor(db, unverified.profileId))!.departments).toEqual([]);
    // Confirmed address: the invitation applies, and the profile is not duplicated.
    const verified = await db.tx((q) => provisionProfile(q, { ...base, verifiedEmail: email.toUpperCase() }));
    expect(verified.profileId).toBe(unverified.profileId);
    expect(verified.acceptedInvitations).toBe(1);
    expect((await loadActor(db, verified.profileId))!.departments.map((d) => d.slug)).toEqual(['mass_media']);
    const again = await db.tx((q) => provisionProfile(q, { ...base, verifiedEmail: email }));
    expect(again.acceptedInvitations).toBe(0);
    const [{ n }] = await db.query(`select count(*)::int as n from profiles where auth_user_id = $1`, [authUserId]);
    expect(n).toBe(1);
  });

  it('a system invitation (no author) gives a named Head only to the verified address', async () => {
    await db.query(
      `insert into invitations (email, department_id, department_role, title, invitee_name)
       values ('lead.events@example.test', (select id from departments where slug='events'), 'head', 'Head of Events', 'Тест Хэд')`);
    const base = { authUserId: randomUUID(), name: 'Google Name', avatarUrl: null, discordUserId: null, membership: null };
    const r = await db.tx((q) => provisionProfile(q, { ...base, verifiedEmail: 'Lead.Events@example.test' }));
    expect(r.acceptedInvitations).toBe(1);
    const actor = (await loadActor(db, r.profileId))!;
    expect(actor.displayName).toBe('Тест Хэд');
    expect(actor.departments.map((d) => `${d.slug}:${d.role}`)).toEqual(['events:head']);
    expect(roleLabels(actor)).toContain('Head of Events');
  });

  it('organisation overview and people directory are for leadership only', async () => {
    expect((await orgOverview(db, ceo)).people).toBeGreaterThan(0);
    await expectCode(orgOverview(db, eventsMember), 'FORBIDDEN');
    expect((await people(db, cos, '')).length).toBeGreaterThan(0);
    await expectCode(people(db, participant, ''), 'FORBIDDEN');
  });

  it('programs: Operations creates, participant applies once, reviewer decides and notifies', async () => {
    await expectCode(db.tx((q) => createProgram(q, participant, { title: 'Чужая программа' })), 'FORBIDDEN');
    const id = await db.tx((q) => createProgram(q, opsHead, { title: 'Интенсив SAT', status: 'open', acceptsApplications: true }));
    const motivation = 'Хочу подготовиться к SAT и заниматься в группе.';
    const appId = await db.tx((q) => applyToProgram(q, participant, id, motivation));
    await expectCode(db.tx((q) => applyToProgram(q, participant, id, motivation)), 'CONFLICT');
    await expectCode(db.tx((q) => decideApplication(q, participant, appId, 'accepted', '')), 'FORBIDDEN');
    await db.tx((q) => decideApplication(q, opsHead, appId, 'accepted', 'Добро пожаловать'));
    const [n] = await db.query(`select title from notifications where user_id = $1 and kind = 'application_decision'`, [participant.id]);
    expect(n.title).toContain('Интенсив SAT');
  });

  it('search returns only what the person may open', async () => {
    const forHead = await searchInternal(db, mediaHead, 'Пост');
    expect(forHead.some((h) => h.type === 'Задача')).toBe(true);
    const forParticipant = await searchInternal(db, participant, 'Пост');
    expect(forParticipant.some((h) => h.type === 'Задача')).toBe(false);
    expect(await searchInternal(db, participant, 'a')).toEqual([]);
  });

  it('mentor and participant keep their study workspaces', () => {
    expect(platformRole(mentor)).toBe('mentor');
    expect(platformRole(participant)).toBe('participant');
    expect(can(admin, 'org.roles.assign')).toBe(true);
  });
});

describe('study operations roles', () => {
  let db: Database;
  let ops: Actor, support: Actor, mentor: Actor, participant: Actor;
  let sat: string, ielts: string;
  beforeAll(async () => {
    db = await seededDb();
    [ops, support, mentor, participant] = await Promise.all([T.opsHead, T.support, T.mentor, T.participant].map((n) => actor(db, n)));
    sat = await podId(db, 'SAT', 1); ielts = await podId(db, 'IELTS', 2);
  }, 30000);
  afterAll(async () => { await db?.close(); });

  it('mentors manage only their own Pods', () => {
    expect(platformRole(ops)).toBe('admin');
    expect(platformRole(support)).toBe('support_agent');
    expect(canManagePod(mentor, sat)).toBe(true);
    expect(canManagePod(mentor, ielts)).toBe(false);
  });

  it('support assigns and transfers participants but cannot manage Pods or roles', async () => {
    const user = await newUser(db, 'Role test participant');
    await db.tx((q) => addMember(q, support, sat, user.id, 'Назначение'));
    await db.tx((q) => transferMember(q, support, sat, ielts, user.id, 'Перевод'));
    expect((await loadActor(db, user.id))?.memberPodIds).toEqual([ielts]);
    await expectCode(db.tx((q) => createPod(q, support, { exam: 'SAT', number: 99 })), 'FORBIDDEN');
    await expectCode(db.tx((q) => archivePod(q, support, sat, 'test')), 'FORBIDDEN');
    await expectCode(db.tx((q) => assignMentor(q, support, sat, user.id, 'test')), 'FORBIDDEN');
    await expectCode(db.tx((q) => grantOrgRole(q, support, { userId: user.id, role: 'curator' })), 'FORBIDDEN');
    await expectCode(db.tx((q) => addMember(q, support, sat, support.id, 'test')), 'VALIDATION');
    await db.tx((q) => removeMember(q, support, ielts, user.id, 'Вывод'));
    expect((await loadActor(db, user.id))?.memberPodIds).toEqual([]);
  });

  it('support reads analytics and feedback without changing it', async () => {
    expect((await podOperationalAnalytics(db, support, sat)).length).toBeGreaterThan(0);
    const directory = await participantDirectory(db, support, 'Алия', true);
    expect(directory.some((x) => x.display_name === 'Алия Н.')).toBe(true);
    await expectCode(podOperationalAnalytics(db, participant, sat), 'FORBIDDEN');
    const feedback = await feedbackForOps(db, support, false);
    expect(feedback.length).toBeGreaterThan(0);
    await expectCode(db.tx((q) => archiveFeedback(q, support, feedback[0].id)), 'FORBIDDEN');
  });

  it('legacy technical staff receive no automatic privileges', async () => {
    const user = await newUser(db, 'Legacy technical employee');
    await db.query("insert into organization_role_assignments (user_id, role) values ($1, 'technical_admin')", [user.id]);
    const legacy = (await loadActor(db, user.id))!;
    expect(platformRole(legacy)).toBe('participant');
    expect(can(legacy, 'org.roles.assign')).toBe(false);
    expect((await db.asUser(legacy.id, (q) => q.query('select id from pod_feedback'))).length).toBe(0);
  });
});

describe('Q&A visibility and moderation', () => {
  let db: Database;
  beforeAll(async () => { db = await seededDb(); });
  afterAll(async () => { await db?.close(); });

  it('keeps Pod discussions and hidden answers private and clears a moderated solution', async () => {
    const { createThread, answerThread, acceptAnswer, hideQa } = await import('@/server/domain/community');
    const participant = await actor(db, T.participant);
    const outsider = await actor(db, T.newcomer);
    const mentor = await actor(db, T.mentor);
    const pod = participant.memberPodIds.find((id) => mentor.mentorPodIds.includes(id))!;
    const thread = await db.tx((q) => createThread(q, participant, { exam: 'SAT', title: 'Private Pod question', body: 'Question body', podId: pod }));
    await expectCode(db.tx((q) => answerThread(q, outsider, thread, 'Not a member')), 'NOT_FOUND');
    await db.tx((q) => answerThread(q, mentor, thread, 'Mentor answer'));
    const [answer] = await db.query(`select id from qa_answers where thread_id=$1`, [thread]);
    await expect(db.asUser(outsider.id, (q) => q.query(`select body from qa_threads where id=$1`, [thread]))).resolves.toEqual([]);
    await expect(db.asUser(outsider.id, (q) => q.query(`select body from qa_answers where id=$1`, [answer.id]))).resolves.toEqual([]);
    await expect(db.asUser(participant.id, (q) => q.query(`select body from qa_answers where id=$1`, [answer.id])))
      .resolves.toEqual([{ body: 'Mentor answer' }]);

    await db.tx((q) => acceptAnswer(q, participant, thread, answer.id));
    await db.tx((q) => hideQa(q, mentor, 'answer', answer.id, 'Moderation'));
    await expect(db.asUser(participant.id, (q) => q.query(`select body from qa_answers where id=$1`, [answer.id]))).resolves.toEqual([]);
    await expectCode(db.tx((q) => acceptAnswer(q, participant, thread, answer.id)), 'VALIDATION');
    await expect(db.query(`select status, accepted_answer_id from qa_threads where id=$1`, [thread]))
      .resolves.toEqual([{ status: 'open', accepted_answer_id: null }]);
  });
});
