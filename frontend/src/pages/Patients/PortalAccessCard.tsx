import { useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, InfoRow } from '../../components/ui';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { getPortalAccess, setPortalAccess } from '../../services/portal';
import { fmtDate, fmtDateTime } from '../../utils/format';

/** Patient-portal status on the staff patient record, with on/off for reception. */
const PortalAccessCard = ({ patientId }: { patientId: string }) => {
  const { can } = usePermission();
  const { data, setData } = useAsync(() => getPortalAccess(patientId), [patientId]);
  const [confirm, setConfirm] = useState(false);

  const toggle = async () => {
    if (!data || data.status === 'none') return;
    const next = data.status === 'active' ? 'disabled' : 'active';
    try {
      setData(await setPortalAccess(patientId, next));
      toastSuccess(next === 'active' ? 'Online access turned on' : 'Online access turned off');
    } catch (e) {
      toastError(e);
      throw e;
    }
  };

  return (
    <Card
      title="Patient portal"
      actions={
        data &&
        data.status !== 'none' &&
        can('patients.edit') && (
          <Button size="sm" variant={data.status === 'active' ? 'ghost' : 'secondary'} className={data.status === 'active' ? 'text-danger' : ''} onClick={() => setConfirm(true)}>
            {data.status === 'active' ? 'Turn off' : 'Turn on'}
          </Button>
        )
      }
    >
      {!data ? (
        <p className="text-sm text-body">Loading…</p>
      ) : data.status === 'none' ? (
        <p className="text-sm text-body">
          Not registered. The patient can create an account at <span className="font-medium text-black">/portal/register</span> with their MRN, mobile number and date of birth.
        </p>
      ) : (
        <dl className="space-y-3">
          <InfoRow label="Status">
            <Badge tone={data.status === 'active' ? 'green' : 'gray'}>{data.status === 'active' ? 'Active' : 'Turned off'}</Badge>
          </InfoRow>
          <InfoRow label="Registered">{fmtDate(data.createdAt)}</InfoRow>
          <InfoRow label="Last sign-in">{data.lastLoginAt ? fmtDateTime(data.lastLoginAt) : 'Never'}</InfoRow>
        </dl>
      )}
      <ConfirmDialog
        open={confirm}
        title={data?.status === 'active' ? 'Turn off online access?' : 'Turn on online access?'}
        message={
          data?.status === 'active'
            ? 'The patient will not be able to sign in to the portal until access is turned back on. Use this if their phone was lost or someone else may know their password.'
            : 'The patient will be able to sign in to the portal again with their existing password.'
        }
        confirmLabel={data?.status === 'active' ? 'Turn off' : 'Turn on'}
        danger={data?.status === 'active'}
        onConfirm={toggle}
        onClose={() => setConfirm(false)}
      />
    </Card>
  );
};

export default PortalAccessCard;
