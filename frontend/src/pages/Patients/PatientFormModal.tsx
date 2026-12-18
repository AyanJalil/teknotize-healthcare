import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Patient, PatientInput } from '../../types';
import { Button, Input, Modal, Select, Textarea } from '../../components/ui';
import { createPatient, findDuplicates, updatePatient } from '../../services/patients';
import { ApiError } from '../../services/config';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, todayYmd } from '../../utils/format';

const EMPTY: PatientInput = {
  firstName: '',
  lastName: '',
  dob: '',
  sex: 'male',
  phone: '',
  cnic: '',
  email: '',
  address: '',
  city: '',
  bloodGroup: '',
  emergencyContact: { name: '', phone: '', relation: '' },
  allergies: [],
  alerts: [],
  medicalHistory: '',
};

interface Props {
  open: boolean;
  onClose: () => void;
  patient?: Patient;
  onSaved: (p: Patient) => void;
}

const PatientFormModal = ({ open, onClose, patient, onSaved }: Props) => {
  const [form, setForm] = useState<PatientInput>(EMPTY);
  const [dups, setDups] = useState<Patient[]>([]);
  const [confirmDup, setConfirmDup] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(patient ? { ...EMPTY, ...patient } : EMPTY);
      setDups([]);
      setConfirmDup(false);
    }
  }, [open, patient]);

  const set = <K extends keyof PatientInput>(k: K, v: PatientInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Look for likely duplicates as identifying fields are filled in.
  const checkDuplicates = async () => {
    if (!form.phone && !form.cnic && !(form.firstName && form.dob)) return;
    try {
      setDups(await findDuplicates(form, patient?.id));
    } catch {
      /* non-blocking */
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = patient ? await updatePatient(patient.id, form) : await createPatient(form, confirmDup);
      toastSuccess(patient ? 'Patient updated' : `Registered ${saved.mrn}`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConfirmDup(true);
        await checkDuplicates();
      }
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={patient ? `Edit ${patient.mrn}` : 'Register patient'}
      description={patient ? undefined : 'An MRN is assigned automatically when you save.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="patient-form" loading={busy} variant={confirmDup ? 'danger' : 'primary'}>
            {confirmDup ? 'Register anyway' : patient ? 'Save changes' : 'Register patient'}
          </Button>
        </>
      }
    >
      {dups.length > 0 && (
        <div className="mb-5 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">Possible duplicate record{dups.length > 1 ? 's' : ''}</p>
          <ul className="mt-2 space-y-1">
            {dups.map((d) => (
              <li key={d.id}>
                <Link to={`/patients/${d.id}`} className="font-medium underline" onClick={onClose}>
                  {d.mrn}
                </Link>{' '}
                — {d.firstName} {d.lastName}, DOB {fmtDate(d.dob)}, {d.phone}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs">Open the existing record instead of creating a new one if it is the same person.</p>
        </div>
      )}
      <form id="patient-form" onSubmit={submit} className="space-y-6">
        <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold text-black">Identity</legend>
          <Input label="First name" required value={form.firstName} onChange={(e) => set('firstName', e.target.value)} onBlur={checkDuplicates} />
          <Input label="Last name" required value={form.lastName} onChange={(e) => set('lastName', e.target.value)} onBlur={checkDuplicates} />
          <Input label="Date of birth" type="date" required max={todayYmd()} value={form.dob} onChange={(e) => set('dob', e.target.value)} onBlur={checkDuplicates} />
          <Select label="Sex" required value={form.sex} onChange={(e) => set('sex', e.target.value as PatientInput['sex'])}>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </Select>
          <Input label="CNIC / ID number" placeholder="35201-1234567-1" value={form.cnic ?? ''} onChange={(e) => set('cnic', e.target.value)} onBlur={checkDuplicates} />
          <Select label="Blood group" placeholder="Unknown" value={form.bloodGroup ?? ''} onChange={(e) => set('bloodGroup', e.target.value)}>
            {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
        </fieldset>
        <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold text-black">Contact</legend>
          <Input label="Phone" type="tel" required placeholder="0300-1234567" value={form.phone} onChange={(e) => set('phone', e.target.value)} onBlur={checkDuplicates} />
          <Input label="Email" type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} />
          <Input label="Address" className="sm:col-span-2" value={form.address} onChange={(e) => set('address', e.target.value)} />
          <Input label="City" value={form.city} onChange={(e) => set('city', e.target.value)} />
        </fieldset>
        <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <legend className="mb-3 text-sm font-semibold text-black">Emergency contact</legend>
          <Input label="Name" value={form.emergencyContact.name} onChange={(e) => set('emergencyContact', { ...form.emergencyContact, name: e.target.value })} />
          <Input label="Phone" type="tel" value={form.emergencyContact.phone} onChange={(e) => set('emergencyContact', { ...form.emergencyContact, phone: e.target.value })} />
          <Input label="Relation" value={form.emergencyContact.relation} onChange={(e) => set('emergencyContact', { ...form.emergencyContact, relation: e.target.value })} />
        </fieldset>
        {!patient && (
          <Textarea label="Known medical history (optional)" value={form.medicalHistory} onChange={(e) => set('medicalHistory', e.target.value)} />
        )}
      </form>
    </Modal>
  );
};

export default PatientFormModal;
