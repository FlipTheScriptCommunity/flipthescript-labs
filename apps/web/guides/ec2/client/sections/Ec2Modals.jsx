import React, { useEffect, useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Select from '@cloudscape-design/components/select';
import Input from '@cloudscape-design/components/input';
import Alert from '@cloudscape-design/components/alert';

const footer = (onDismiss, onConfirm, label, { busy, disabled } = {}) => (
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

export function TerminateModal({
  instance,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  return (
    <Modal
      visible={Boolean(instance)}
      onDismiss={onDismiss}
      header="Terminate (delete) instance?"
      footer={footer(onDismiss, onConfirm, 'Terminate (delete)', { busy })}
    >
      <SpaceBetween size="m">
        <Alert type="warning">
          On an EBS-backed instance, the default action is for the root EBS
          volume to be deleted when the instance is terminated. Storage on any
          local drives will be lost.
        </Alert>
        <Box>
          Are you sure you want to terminate{' '}
          <Box variant="strong" display="inline">
            {instance?.id}
          </Box>
          {instance?.name ? ` (${instance.name})` : ''}?
        </Box>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

// Actions → Security → Modify IAM role.
export function ModifyRoleModal({
  instance,
  profiles,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const [choice, setChoice] = useState(null);
  useEffect(() => {
    if (instance) setChoice(instance.iamProfile || '');
  }, [instance]);
  const options = [
    { value: '', label: 'No IAM Role' },
    ...(profiles || []).map((p) => ({
      value: p.name,
      label: p.name,
      description: p.roleName ? `Role: ${p.roleName}` : undefined,
    })),
  ];
  return (
    <Modal
      visible={Boolean(instance)}
      onDismiss={onDismiss}
      header="Modify IAM role"
      footer={footer(
        onDismiss,
        () => onConfirm(choice || null),
        'Update IAM role',
        {
          busy,
          disabled: choice === null,
        },
      )}
    >
      <SpaceBetween size="m">
        <Box color="text-body-secondary">
          Attach an IAM role to your instance. The instance gets temporary
          credentials for the role through the instance metadata service — no
          access keys stored on the server.
        </Box>
        <FormField label="Instance ID">
          <Input value={instance?.id || ''} readOnly />
        </FormField>
        <FormField
          label="IAM role"
          description="Select an IAM role to attach to your instance."
        >
          <Select
            selectedOption={options.find((o) => o.value === choice) || null}
            onChange={(e) => setChoice(e.detail.selectedOption.value)}
            options={options}
            placeholder="Choose IAM role"
            empty="No instance profiles. Create a role for EC2 in the IAM console."
          />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

export function CreateKeyPairModal({
  visible,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const [name, setName] = useState('');
  useEffect(() => {
    if (visible) setName('');
  }, [visible]);
  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header="Create key pair"
      footer={footer(
        onDismiss,
        () => onConfirm(name.trim()),
        'Create key pair',
        {
          busy,
          disabled: !name.trim(),
        },
      )}
    >
      <SpaceBetween size="m">
        <Alert type="info">
          When prompted, store the private key in a secure and accessible
          location on your computer. You will need it later to connect to your
          instance.
        </Alert>
        <FormField
          label="Key pair name"
          constraintText="The name can include up to 255 ASCII characters. It can't include leading or trailing spaces."
        >
          <Input
            value={name}
            onChange={(e) => setName(e.detail.value)}
            placeholder="my-key-pair"
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>
        <Box variant="small">
          Key pair type: RSA · Private key file format: .pem
        </Box>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
