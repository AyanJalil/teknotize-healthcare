import { useEffect, useState } from 'react';
import type { Bed, PatientRef } from '../../types';
import { Button, Input, Modal, Select } from '../../components/ui';
import PatientPicker from '../../components/PatientPicker';
import { admitPatient, getBeds } from '../../services/admissions';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { money } from '../../utils/format';

const AdmitModal = ({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string) => void }) => {
  const { doctors, wards } = useLookups();
  const [patient, setPatient] = useState<PatientRef | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [reason, setReason] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [wardId, setWardId] = useState('');
  const [bedId, setBedId] = useState('');
  const [beds, setBeds] = useState<Bed[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPatient(null);
    setDoctorId('');
    setReason('');
    setDiagnosis('');
    setWardId('');
    setBedId('');
    getBeds().then(setBeds).catch(toastError);
  }, [open]);

  const free = beds.filter((b) => b.wardId === wardId && b.status === 'available');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return toastError('Select a patient.');
    setBusy(true);
    try {
      const a = await admitPatient({ patientId: patient.id, doctorId, reason, diagnosis, bedId });
      toastSuccess(`Admitted — ${a.number}`);
      onSaved(a.id);
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Admit patient"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admit-form" loading={busy}>Admit</Button>
        </>
      }
    >
      <form id="admit-form" onSubmit={submit} className="space-y-4">
        <PatientPicker value={patient} onChange={setPatient} required />
        <Select label="Admitting doctor" required placeholder="Select doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          {doctors().map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Input label="Reason for admission" required value={reason} onChange={(e) => setReason(e.target.value)} />
        <Input label="Provisional diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
        <div className="grid grid-cols-2 gap-4">
          <Select label="Ward" required placeholder="Select ward" value={wardId} onChange={(e) => { setWardId(e.target.value); setBedId(''); }}>
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({beds.filter((b) => b.wardId === w.id && b.status === 'available').length} free) · {money(w.dailyRate)}/day
              </option>
            ))}
          </Select>
          <Select label="Bed" required placeholder={wardId ? (free.length ? 'Select bed' : 'No free beds') : 'Select ward first'} value={bedId} disabled={!free.length} onChange={(e) => setBedId(e.target.value)}>
            {free.map((b) => <option key={b.id} value={b.id}>{b.number}</option>)}
          </Select>
        </div>
      </form>
    </Modal>
  );
};

export default AdmitModal;
