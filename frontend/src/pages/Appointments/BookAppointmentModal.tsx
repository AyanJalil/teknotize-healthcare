import { useEffect, useState } from 'react';
import clsx from 'clsx';
import type { Appointment, PatientRef } from '../../types';
import { Button, Input, Modal, Select } from '../../components/ui';
import PatientPicker from '../../components/PatientPicker';
import { bookAppointment, getAvailableSlots, rescheduleAppointment } from '../../services/appointments';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { todayYmd } from '../../utils/format';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialPatient?: PatientRef | null;
  /** When set, the modal reschedules this appointment instead of booking. */
  reschedule?: Appointment | null;
  walkIn?: boolean;
}

const BookAppointmentModal = ({ open, onClose, onSaved, initialPatient, reschedule, walkIn }: Props) => {
  const { doctors, departmentName } = useLookups();
  const [patient, setPatient] = useState<PatientRef | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [type, setType] = useState<Appointment['type']>('consultation');
  const [slots, setSlots] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPatient(reschedule?.patient ?? initialPatient ?? null);
    setDoctorId(reschedule?.doctorId ?? '');
    setDate(reschedule?.date ?? todayYmd());
    setTime('');
    setReason(reschedule?.reason ?? '');
    setType(walkIn ? 'walk_in' : 'consultation');
  }, [open, reschedule, initialPatient, walkIn]);

  useEffect(() => {
    if (!open || !doctorId || !date || walkIn) {
      setSlots(null);
      return;
    }
    let alive = true;
    setSlots(null);
    getAvailableSlots(doctorId, date)
      .then((s) => alive && setSlots(s))
      .catch(() => alive && setSlots([]));
    return () => {
      alive = false;
    };
  }, [open, doctorId, date, walkIn]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return toastError('Select a patient.');
    if (!walkIn && !time) return toastError('Pick a time slot.');
    setBusy(true);
    try {
      if (reschedule) {
        await rescheduleAppointment(reschedule.id, date, time);
        toastSuccess('Appointment rescheduled');
      } else {
        const a = await bookAppointment({ patientId: patient.id, doctorId, date: walkIn ? todayYmd() : date, time, type, reason });
        toastSuccess(walkIn ? `Walk-in added — token ${a.token}` : `Booked ${a.number} at ${a.time}`);
      }
      onSaved();
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  const title = reschedule ? `Reschedule ${reschedule.number}` : walkIn ? 'Add walk-in patient' : 'Book appointment';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={walkIn ? 'The patient is checked in and given the next queue token.' : undefined}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="book-form" loading={busy}>
            {reschedule ? 'Reschedule' : walkIn ? 'Add to queue' : 'Book'}
          </Button>
        </>
      }
    >
      <form id="book-form" onSubmit={submit} className="space-y-4">
        {reschedule ? (
          <p className="text-sm text-body">
            Patient: <span className="font-medium text-black">{reschedule.patient?.name}</span>
          </p>
        ) : (
          <PatientPicker value={patient} onChange={setPatient} required />
        )}
        <Select label="Doctor" required placeholder="Select doctor" value={doctorId} disabled={!!reschedule} onChange={(e) => setDoctorId(e.target.value)}>
          {doctors().map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} — {departmentName(d.departmentId)}
            </option>
          ))}
        </Select>
        {!walkIn && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Date" type="date" required min={todayYmd()} value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} />
              {!reschedule && (
                <Select label="Visit type" value={type} onChange={(e) => setType(e.target.value as Appointment['type'])}>
                  <option value="consultation">Consultation</option>
                  <option value="follow_up">Follow-up</option>
                </Select>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-black">
                Time slot<span className="ml-0.5 text-danger">*</span>
              </p>
              {!doctorId ? (
                <p className="text-sm text-body">Select a doctor to see free slots.</p>
              ) : slots === null ? (
                <p className="text-sm text-body">Loading slots…</p>
              ) : !slots.length ? (
                <p className="text-sm text-body">The doctor has no free slots on this day.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {slots
                    .filter((s) => date !== todayYmd() || s >= new Date().toTimeString().slice(0, 5))
                    .map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setTime(s)}
                        aria-pressed={time === s}
                        className={clsx(
                          'rounded-md border px-2 py-1.5 text-sm tabular-nums',
                          time === s ? 'border-primary bg-primary text-white' : 'border-stroke hover:border-primary',
                        )}
                      >
                        {s}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </>
        )}
        {!reschedule && <Input label="Reason for visit" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Fever for 3 days" />}
      </form>
    </Modal>
  );
};

export default BookAppointmentModal;
