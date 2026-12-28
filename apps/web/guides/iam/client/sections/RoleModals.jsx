import React, { useEffect, useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import Input from '@cloudscape-design/components/input';
import FormField from '@cloudscape-design/components/form-field';
import Alert from '@cloudscape-design/components/alert';

const Footer = ({ onDismiss, onConfirm, label, busy, disabled }) => (
  <Box float="right">
    <SpaceBetween direction="horizontal" size="xs">
      <Button variant="link" onClick={onDismiss}>
        Cancel
      </Button>
      <Button
        variant="primary"
        loading={busy}
        disabled={disabled}
        onClick={onConfirm}
      >
        {label}
      </Button>
    </SpaceBetween>
  </Box>
);

// Delete role: type its name to confirm, as in the console.
export function DeleteRoleModal({ role, onDismiss, onConfirm, busy, error }) {
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(''), [role]);
  return (
    <Modal
      visible={Boolean(role)}
      onDismiss={onDismiss}
      header={`Delete ${role?.name || ''}?`}
      footer={
        <Footer
          onDismiss={onDismiss}
          onConfirm={onConfirm}
          label="Delete"
          busy={busy}
          disabled={typed !== role?.name}
        />
      }
    >
      <SpaceBetween size="m">
        <Box>
          Deleting this role also removes its permissions policies and its
          instance profile. Any EC2 instance using it loses its credentials.
          This can't be undone.
        </Box>
        <FormField
          label={`To confirm deletion, enter the role name: ${role?.name || ''}`}
        >
          <Input
            value={typed}
            placeholder={role?.name}
            onChange={({ detail }) => setTyped(detail.value)}
          />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

export function RemovePoliciesModal({
  policies,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const n = policies?.length || 0;
  return (
    <Modal
      visible={n > 0}
      onDismiss={onDismiss}
      header={`Remove ${n === 1 ? policies[0].name : `${n} policies`}?`}
      footer={
        <Footer
          onDismiss={onDismiss}
          onConfirm={onConfirm}
          label="Remove policies"
          busy={busy}
        />
      }
    >
      <SpaceBetween size="m">
        <Box>
          The role loses the permissions these policies grant.
          {policies?.some((p) => p.inline) &&
            ' Inline policies are deleted permanently.'}
        </Box>
        <ul>
          {(policies || []).map((p) => (
            <li key={p.key}>{p.name}</li>
          ))}
        </ul>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
