import React, { useEffect, useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Alert from '@cloudscape-design/components/alert';

// "Delete function", like the real console: type "confirm" to enable it.
export function DeleteFunctionModal({
  fnName,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (fnName) setTyped('');
  }, [fnName]);

  return (
    <Modal
      visible={Boolean(fnName)}
      onDismiss={onDismiss}
      header={`Delete function ${fnName ?? ''}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={typed !== 'confirm'}
              loading={busy}
              onClick={onConfirm}
            >
              Delete
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          Deleting a function permanently removes the function code. The related
          logs and roles are retained in your account.
        </Box>
        <Alert type="info">
          Triggers that invoke this function, such as an S3 event notification,
          stay on their source until you remove them there.
        </Alert>
        <FormField label="To confirm deletion, type confirm in the field.">
          <Input
            value={typed}
            onChange={(e) => setTyped(e.detail.value)}
            placeholder="confirm"
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

export function DeleteTriggerModal({
  trigger,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  return (
    <Modal
      visible={Boolean(trigger)}
      onDismiss={onDismiss}
      header="Delete trigger"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={onConfirm}>
              Delete
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          Are you sure you want to delete the trigger{' '}
          <Box variant="strong" display="inline">
            S3: {trigger?.bucket}
          </Box>
          ? The bucket stops sending events to this function, and the permission
          that allowed S3 to invoke it is removed.
        </Box>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
