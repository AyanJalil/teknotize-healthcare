import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { Button, Card, Select, Textarea } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { toastError } from '../../hooks/fireToast';
import { MAX_UPCOMING, bookMyAppointment, getPortalDirectory, type MyAppointment, type PortalDoctor } from '../../services/portal';
import { money } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import SlotPicker, { firstWorkingDay } from './SlotPicker';
import { apptWhen, dayList, time12 } from './portalFormat';

const STEPS = ['Doctor', 'Date & time', 'Confirm'];

const DoctorCard = ({ d, selected, onPick }: { d: PortalDoctor; selected: boolean; onPick: () => void }) => (
  <button
    type="button"
    onClick={onPick}
    aria-pressed={selected}
    className={clsx(
      'flex w-full flex-col gap-2 rounded-lg border bg-white p-4 text-left transition',
      selected ? 'border-primary ring-2 ring-primary/20' : 'border-stroke hover:border-primary/50',
    )}
  >
    <span className="flex items-start justify-between gap-3">
      <span>
        <span className="block text-sm font-semibold text-black">{d.name}</span>
        <span className="text-sm text-primary-700">{d.departmentName}</span>
      </span>
      <span className="text-right">
        <span className="block text-sm font-semibold tabular-nums text-black">{money(d.fee)}</span>
        <span className="text-xs text-body">consultation</span>
      </span>
    </span>
    <span className="text-xs text-body">
      {dayList(d.days)} · {time12(d.start)} – {time12(d.end)}
    </span>
  </button>
);

const PortalBook = () => {
  const [params] = useSearchParams();
  const { data: dir, loading } = useAsync(getPortalDirectory, []);
  const [step, setStep] = useState(0);
  const [dept, setDept] = useState('');
  const [doctor, setDoctor] = useState<PortalDoctor | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [type, setType] = useState<'consultation' | 'follow_up'>('consultation');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<MyAppointment | null>(null);

  const pickDoctor = (d: PortalDoctor) => {
    setDoctor(d);
    setDate(firstWorkingDay(d));
    setTime('');
    setStep(1);
  };

  // /portal/book?doctor=<id>[&type=follow_up] jumps straight to that doctor.
  useEffect(() => {
    const id = params.get('doctor');
    const d = id && dir?.doctors.find((x) => x.id === id);
    if (d) {
      pickDoctor(d);
      if (params.get('type') === 'follow_up') setType('follow_up');
    }
  }, [dir, params]);

  const doctors = useMemo(() => (dir?.doctors ?? []).filter((d) => !dept || d.departmentId === dept), [dir, dept]);

  const confirm = async () => {
    if (!doctor) return;
    setBusy(true);
    try {
      setDone(await bookMyAppointment({ doctorId: doctor.id, date, time, type, reason }));
    } catch (e) {
      toastError(e);
      // The slot may have just been taken: send the patient back to choose again.
      if ((e as { status?: number }).status === 409) {
        setTime('');
        setStep(1);
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading && !dir) return <Loader fullScreen={false} />;

  if (done) {
    return (
      <Card className="mx-auto max-w-xl">
        <div className="flex flex-col items-center py-4 text-center">
          <CheckCircleIcon className="h-12 w-12 text-success" />
          <h1 className="mt-3 text-xl font-semibold text-black">Appointment booked</h1>
          <p className="mt-1 text-sm text-body">Reference {done.number}</p>
          <dl className="mt-5 w-full space-y-2 rounded-lg bg-whiten p-4 text-left text-sm">
            <div className="flex justify-between gap-3"><dt className="text-body">When</dt><dd className="font-medium text-black">{apptWhen(done)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-body">Doctor</dt><dd className="font-medium text-black">{done.doctorName}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-body">Department</dt><dd className="text-black">{done.departmentName}</dd></div>
            {done.fee !== undefined && (
              <div className="flex justify-between gap-3"><dt className="text-body">Fee (pay at the counter)</dt><dd className="tabular-nums text-black">{money(done.fee)}</dd></div>
            )}
          </dl>
          <p className="mt-4 text-sm text-body">
            Please arrive 15 minutes early and check in at reception. You can cancel or change the time online until an hour before.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link to="/portal/appointments" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-800">
              My appointments
            </Link>
            <Link to="/portal" className="inline-flex h-10 items-center rounded-md border border-stroke bg-white px-4 text-sm font-medium text-black hover:bg-whiten">
              Home
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      <PortalHeading title="Book an appointment" subtitle={`Up to ${MAX_UPCOMING} upcoming online bookings at a time. Fees are paid at the hospital.`} />

      <ol className="mb-5 flex items-center gap-2 text-sm" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <button
              type="button"
              disabled={i > step || (i > 0 && !doctor)}
              onClick={() => setStep(i)}
              aria-current={i === step ? 'step' : undefined}
              className={clsx(
                'flex items-center gap-2 rounded-full px-1 py-0.5',
                i === step ? 'font-semibold text-black' : i < step ? 'text-primary hover:underline' : 'text-body',
              )}
            >
              <span
                className={clsx(
                  'flex h-6 w-6 items-center justify-center rounded-full text-xs',
                  i === step ? 'bg-primary text-white' : i < step ? 'bg-primary-50 text-primary-800' : 'bg-white text-body ring-1 ring-stroke',
                )}
              >
                {i + 1}
              </span>
              <span className="hidden sm:inline">{s}</span>
            </button>
            {i < STEPS.length - 1 && <span className="h-px w-6 bg-stroke sm:w-10" aria-hidden />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Department">
            {[{ id: '', name: 'All departments' }, ...(dir?.departments ?? [])].map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDept(d.id)}
                aria-pressed={dept === d.id}
                className={clsx(
                  'rounded-full border px-3 py-1.5 text-sm transition',
                  dept === d.id ? 'border-primary bg-primary-50 font-medium text-primary-800' : 'border-stroke bg-white text-body hover:text-black',
                )}
              >
                {d.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {doctors.map((d) => (
              <DoctorCard key={d.id} d={d} selected={doctor?.id === d.id} onPick={() => pickDoctor(d)} />
            ))}
          </div>
        </Card>
      )}

      {step === 1 && doctor && (
        <Card
          title={
            <span>
              {doctor.name} <span className="font-normal text-body">· {doctor.departmentName}</span>
            </span>
          }
          actions={<Button size="sm" variant="ghost" onClick={() => setStep(0)}>Change doctor</Button>}
        >
          <SlotPicker doctor={doctor} date={date} time={time} onDate={setDate} onTime={setTime} />
          <div className="mt-6 flex justify-end">
            <Button disabled={!time} onClick={() => setStep(2)}>Continue</Button>
          </div>
        </Card>
      )}

      {step === 2 && doctor && (
        <Card title="Confirm your appointment">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <dl className="space-y-3 rounded-lg bg-whiten p-4 text-sm">
              <div><dt className="text-body">Doctor</dt><dd className="font-medium text-black">{doctor.name} · {doctor.departmentName}</dd></div>
              <div className="flex items-end justify-between gap-3">
                <div><dt className="text-body">When</dt><dd className="font-medium text-black">{apptWhen({ date, time })}</dd></div>
                <button type="button" onClick={() => setStep(1)} className="text-sm font-medium text-primary hover:underline">Change</button>
              </div>
              <div><dt className="text-body">Consultation fee</dt><dd className="tabular-nums text-black">{money(doctor.fee)} <span className="text-body">· paid at the hospital</span></dd></div>
            </dl>
            <div className="space-y-4">
              <Select label="Visit type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
                <option value="consultation">New problem / consultation</option>
                <option value="follow_up">Follow-up of a previous visit</option>
              </Select>
              <Textarea
                label="Reason for visit"
                required
                rows={3}
                maxLength={300}
                placeholder="e.g. Fever and cough for 3 days"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                hint="A short note helps the doctor prepare. Do not use this for emergencies."
              />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
            <Button onClick={confirm} loading={busy} disabled={!reason.trim()}>Confirm booking</Button>
          </div>
        </Card>
      )}
    </>
  );
};

export default PortalBook;
