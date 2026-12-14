import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, seededDb, newUser, podId, expectCode } from './helpers';
import { can, canManagePod, platformRole, loadActor, type Actor } from '@/server/authz';
import { addMember, archivePod, assignMentor, createPod, participantDirectory, podOperationalAnalytics, removeMember, transferMember } from '@/server/domain/pods';
import { assignOrgRole, revokeOrgRole } from '@/server/domain/org';
import { archiveFeedback, feedbackForOps } from '@/server/domain/support';
import { DEMO_PERSONAS } from '@/server/db/seed';
import { buildNav } from '@/server/nav';
import type { Database } from '@/server/db/client';

describe('four platform roles', () => {
  let db: Database;
  let admin: Actor, support: Actor, mentor: Actor, participant: Actor;
  let sat: string, ielts: string;
  beforeAll(async () => {
    db = await seededDb();
    [admin,support,mentor,participant] = await Promise.all(['Камила Т.','Олжас Б.','Ерлан К.','Айгерим С.'].map(n=>actor(db,n)));
    sat = await podId(db,'SAT',1); ielts = await podId(db,'IELTS',2);
  }, 30000);
  afterAll(async () => { await db?.close(); });
  it('exposes exactly four demo entry points and role-specific navigation', () => {
    expect(DEMO_PERSONAS.map(p=>p.label)).toEqual(['Admin','Support Agent','Mentor','Participant']);
    expect([admin,support,mentor,participant].map(platformRole)).toEqual(['admin','support_agent','mentor','participant']);
    expect(can(admin,'org.roles.assign')).toBe(true);
    const links = buildNav(support).flatMap(g=>g.items.map(i=>i.href));
    expect(links).toContain('/app/ops/people');
    expect(links).not.toContain('/app/org/roles');
    expect(links).not.toContain('/app/ops/banks');
    expect(buildNav(mentor).flatMap(g=>g.items.map(i=>i.href))).toContain('/app?view=member');
    expect(canManagePod(mentor,sat)).toBe(true);
    expect(canManagePod(mentor,ielts)).toBe(false);
  });
  it('support can assign and transfer participants while remaining unable to manage Pods or roles', async () => {
    const user=await newUser(db,'Role test participant');
    await db.tx(q=>addMember(q,support,sat,user.id,'Назначение'));
    await db.tx(q=>transferMember(q,support,sat,ielts,user.id,'Перевод'));
    expect((await loadActor(db,user.id))?.memberPodIds).toEqual([ielts]);
    await expectCode(db.tx(q=>createPod(q,support,{exam:'SAT',number:99})), 'FORBIDDEN');
    await expectCode(db.tx(q=>archivePod(q,support,sat,'test')), 'FORBIDDEN');
    await expectCode(db.tx(q=>assignMentor(q,support,sat,user.id,'test')), 'FORBIDDEN');
    await expectCode(db.tx(q=>assignOrgRole(q,support,user.id,'operations_admin','test')), 'FORBIDDEN');
    const [assignment]=await db.query('select id from organization_role_assignments where user_id=$1',[admin.id]);
    await expectCode(db.tx(q=>revokeOrgRole(q,support,assignment.id)), 'FORBIDDEN');
    await expectCode(db.tx(q=>addMember(q,support,sat,support.id,'test')), 'VALIDATION');
    await db.tx(q=>removeMember(q,support,ielts,user.id,'Вывод'));
    expect((await loadActor(db,user.id))?.memberPodIds).toEqual([]);
  });
  it('support can inspect analytics and confidential feedback without changing it', async () => {
    expect((await podOperationalAnalytics(db,support,sat)).length).toBeGreaterThan(0);
    const directory=await participantDirectory(db,support,'Алия',true);
    expect(directory.some(x=>x.display_name==='Алия Н.')).toBe(true);
    await expectCode(podOperationalAnalytics(db,participant,sat),'FORBIDDEN');
    const feedback=await feedbackForOps(db,support,false);
    expect(feedback.length).toBeGreaterThan(0);
    await expectCode(db.tx(q=>archiveFeedback(q,support,feedback[0].id)), 'FORBIDDEN');
    expect(can(support,'admin.integrations')).toBe(false);
  });
  it('legacy technical staff receive no automatic privileges; an Admin grants access explicitly', async () => {
    const user = await newUser(db,'Legacy technical employee');
    await db.query("insert into organization_role_assignments (user_id,role) values ($1,'technical_admin')",[user.id]);
    const legacy = (await loadActor(db,user.id))!;
    expect(platformRole(legacy)).toBe('participant');
    expect(can(legacy,'org.roles.assign')).toBe(false);
    expect(can(legacy,'admin.integrations')).toBe(false);
    expect(can(legacy,'ops.pods.members.manage')).toBe(false);
    expect((await db.asUser(legacy.id,q=>q.query('select id from pod_feedback'))).length).toBe(0);
    await expectCode(db.tx(q=>assignOrgRole(q,legacy,legacy.id,'operations_admin','test')),'FORBIDDEN');
    await db.tx(q=>assignOrgRole(q,admin,legacy.id,'operations_admin','Trusted staff approved'));
    const trusted = (await loadActor(db,legacy.id))!;
    expect(platformRole(trusted)).toBe('admin');
    expect(can(trusted,'admin.integrations')).toBe(true);
    expect(platformRole({...support,orgRoles:['technical_admin','support_agent']})).toBe('support_agent');
    expect(platformRole(await actor(db,'Дана М.'))).toBe('admin');
  });
});
