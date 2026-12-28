import React, { useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import Alert from '@cloudscape-design/components/alert';
import PolicyPicker from './PolicyPicker';

// Role → Add permissions → Attach policies.
export default function AttachPolicies({
  role,
  policies,
  loading,
  error,
  onCancel,
  onAttach,
}) {
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const attach = async () => {
    setBusy(true);
    setSubmitError(null);
    try {
      await onAttach(selected);
    } catch (e) {
      setSubmitError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ContentLayout
      header={<Header variant="h1">Attach policy to {role.name}</Header>}
    >
      <SpaceBetween size="l">
        {submitError && (
          <Alert type="error" header="Could not attach the policies">
            {submitError}
          </Alert>
        )}
        <PolicyPicker
          policies={policies}
          loading={loading}
          error={error}
          selected={selected}
          onChange={setSelected}
          exclude={role.managed.map((p) => p.arn)}
          title="Other permissions policies"
          description={`Current permissions policies: ${role.managed.length + role.inline.length}`}
        />
        <SpaceBetween direction="horizontal" size="xs">
          <Button variant="link" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!selected.length}
            onClick={attach}
          >
            Add permissions
          </Button>
        </SpaceBetween>
      </SpaceBetween>
    </ContentLayout>
  );
}
