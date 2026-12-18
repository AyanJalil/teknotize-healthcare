import type { LabFlag, LabOrder, LabOrderTest, LabTest, ListQuery, Paged } from '../types';
import { ApiError, apiCall } from './config';
import {
  audit,
  clone,
  commit,
  db,
  matches,
  nextNo,
  notFound,
  nowIso,
  paginate,
  patientName,
  requirePerm,
  uid,
  withPatient,
} from './mock/db';

export const getLabTests = () =>
  apiCall<LabTest[]>({ url: 'lab/tests', method: 'get' }, () => clone(db().labTests));

export const saveLabTest = (t: Omit<LabTest, 'id'> & { id?: string }) =>
  apiCall<LabTest>({ url: t.id ? `lab/tests/${t.id}` : 'lab/tests', method: t.id ? 'patch' : 'post', data: t }, () => {
    requirePerm('admin.config');
    const d = db();
    if (!t.code.trim() || !t.name.trim()) throw new ApiError(422, 'Code and name are required.');
    if (d.labTests.some((x) => x.code === t.code && x.id !== t.id)) throw new ApiError(409, 'Test code already exists.');
    if (t.id) {
      const cur = d.labTests.find((x) => x.id === t.id);
      if (!cur) notFound('Test');
      Object.assign(cur, t);
      audit('update', 'lab_test', cur.id, cur.code);
      commit();
      return clone(cur);
    }
    const created = { ...t, id: uid() } as LabTest;
    d.labTests.push(created);
    audit('create', 'lab_test', created.id, created.code);
    commit();
    return clone(created);
  });

export const getLabOrders = (q: ListQuery & { patientId?: string } = {}) =>
  apiCall<Paged<LabOrder>>({ url: 'lab/orders', method: 'get', data: q }, () => {
    requirePerm('lab.view');
    const statusOrder = ['ordered', 'collected', 'in_process', 'completed', 'verified', 'rejected'];
    const list = db()
      .labOrders.filter(
        (o) =>
          (!q.status || (q.status === 'pending' ? !['verified', 'rejected'].includes(o.status) : o.status === q.status)) &&
          (!q.patientId || o.patientId === q.patientId) &&
          matches(q.search, o.number, patientName(o.patientId), o.sampleBarcode),
      )
      .sort(
        (a, b) =>
          (a.priority === 'urgent' ? 0 : 1) - (b.priority === 'urgent' ? 0 : 1) ||
          statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
          b.orderedAt.localeCompare(a.orderedAt),
      );
    return clone(paginate(list, q));
  });

export const getLabOrder = (id: string) =>
  apiCall<LabOrder>({ url: `lab/orders/${id}`, method: 'get' }, () => {
    requirePerm('lab.view');
    const o = db().labOrders.find((x) => x.id === id);
    if (!o) notFound('Lab order');
    return clone(withPatient(o));
  });

const order = (id: string) => {
  const o = db().labOrders.find((x) => x.id === id);
  if (!o) notFound('Lab order');
  return o;
};

export const collectSample = (id: string) =>
  apiCall<LabOrder>({ url: `lab/orders/${id}/collect`, method: 'post' }, () => {
    const user = requirePerm('lab.process');
    const o = order(id);
    if (o.status !== 'ordered') throw new ApiError(422, 'Sample already collected.');
    o.status = 'collected';
    o.collectedAt = nowIso();
    o.collectedBy = user.id;
    o.sampleBarcode = `SMP${String(Date.now()).slice(-8)}`;
    audit('collect', 'lab_order', o.id, o.sampleBarcode);
    commit();
    return clone(o);
  });

export const startProcessing = (id: string) =>
  apiCall<LabOrder>({ url: `lab/orders/${id}/process`, method: 'post' }, () => {
    requirePerm('lab.process');
    const o = order(id);
    if (o.status !== 'collected') throw new ApiError(422, 'Collect the sample first.');
    o.status = 'in_process';
    audit('process', 'lab_order', o.id);
    commit();
    return clone(o);
  });

export const rejectSample = (id: string, reason: string) =>
  apiCall<LabOrder>({ url: `lab/orders/${id}/reject`, method: 'post', data: { reason } }, () => {
    requirePerm('lab.process');
    const o = order(id);
    if (!reason.trim()) throw new ApiError(422, 'A rejection reason is required.');
    if (['verified', 'rejected'].includes(o.status)) throw new ApiError(422, 'This order is closed.');
    o.status = 'rejected';
    o.rejectionReason = reason;
    audit('reject', 'lab_order', o.id, reason);
    commit();
    return clone(o);
  });

/** Flag a numeric result against the test's reference range. */
export function flagResult(test: LabTest | undefined, value: string): LabFlag {
  const n = Number(value);
  if (!test || value.trim() === '' || Number.isNaN(n) || test.refHigh === undefined || test.refLow === undefined) {
    return 'normal';
  }
  const span = test.refHigh - test.refLow;
  if (n > test.refHigh + span || n < test.refLow - span / 2) return 'critical';
  if (n > test.refHigh) return 'high';
  if (n < test.refLow) return 'low';
  return 'normal';
}

export const enterResults = (id: string, tests: LabOrderTest[]) =>
  apiCall<LabOrder>({ url: `lab/orders/${id}/results`, method: 'post', data: { tests } }, () => {
    const user = requirePerm('lab.process');
    const o = order(id);
    if (!['collected', 'in_process', 'completed', 'verified'].includes(o.status)) {
      throw new ApiError(422, 'Results can be entered after the sample is collected.');
    }
    if (tests.some((t) => !t.result?.trim())) throw new ApiError(422, 'Enter a result for every test.');
    const catalog = db().labTests;
    if (o.status === 'verified' || o.status === 'completed') {
      // Corrections are versioned, not silent overwrites.
      const changed = tests
        .map((t, i) => ({ t, prev: o.tests[i]?.result }))
        .filter(({ t, prev }) => t.result !== prev)
        .map(({ t, prev }) => `${t.name}: ${prev} → ${t.result}`);
      if (changed.length) o.revisions.push({ at: nowIso(), by: user.id, note: changed.join('; ') });
    }
    o.tests = tests.map((t) => ({ ...t, flag: flagResult(catalog.find((c) => c.id === t.testId), t.result ?? '') }));
    o.status = 'completed';
    o.resultedAt = nowIso();
    o.resultedBy = user.id;
    o.verifiedAt = undefined;
    o.verifiedBy = undefined;
    audit('result', 'lab_order', o.id, o.number);
    commit();
    return clone(o);
  });

export const verifyResults = (id: string) =>
  apiCall<LabOrder>({ url: `lab/results/${id}/verify`, method: 'post' }, () => {
    const user = requirePerm('lab.verify');
    const o = order(id);
    if (o.status !== 'completed') throw new ApiError(422, 'Only completed results can be verified.');
    o.status = 'verified';
    o.verifiedAt = nowIso();
    o.verifiedBy = user.id;
    audit('verify', 'lab_order', o.id, o.number);
    commit();
    return clone(o);
  });

/** Walk-in lab order from the lab counter (no encounter). */
export const createLabOrder = (patientId: string, doctorId: string, testIds: string[], priority: LabOrder['priority']) =>
  apiCall<LabOrder>({ url: 'lab/orders', method: 'post', data: { patientId, doctorId, testIds, priority } }, () => {
    requirePerm('lab.process');
    const d = db();
    if (!patientId || !testIds.length) throw new ApiError(422, 'Select a patient and at least one test.');
    const tests = d.labTests.filter((t) => testIds.includes(t.id));
    const o: LabOrder = {
      id: uid(),
      number: nextNo('lab', 'LAB-'),
      patientId,
      doctorId,
      priority,
      status: 'ordered',
      tests: tests.map((t) => ({ testId: t.id, name: t.name, unit: t.unit, refText: t.refText })),
      orderedAt: nowIso(),
      revisions: [],
    };
    d.labOrders.push(o);
    audit('order', 'lab_order', o.id, o.number);
    commit();
    return clone(o);
  });
