import React, { useEffect, useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Alert from '@cloudscape-design/components/alert';

// The S3 console's destructive confirmations: each one makes you type a
// phrase (the bucket name, or "permanently delete") before the button works.

const PERMANENTLY_DELETE = 'permanently delete';

function ConfirmModal({
  visible,
  header,
  onDismiss,
  onConfirm,
  confirmLabel,
  phrase,
  inputLabel,
  children,
  busy,
  error,
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (visible) setTyped('');
  }, [visible]);

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header={header}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={typed !== phrase}
              loading={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {children}
        <FormField label={inputLabel}>
          <Input
            value={typed}
            onChange={(e) => setTyped(e.detail.value)}
            placeholder={phrase}
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>
        {error}
      </SpaceBetween>
    </Modal>
  );
}

export function DeleteBucketModal({
  bucket,
  onDismiss,
  onConfirm,
  onEmpty,
  busy,
  error,
}) {
  return (
    <ConfirmModal
      visible={Boolean(bucket)}
      header="Delete bucket"
      onDismiss={onDismiss}
      onConfirm={onConfirm}
      confirmLabel="Delete bucket"
      phrase={bucket?.name}
      inputLabel="To confirm deletion, enter the name of the bucket in the text input field."
      busy={busy}
      error={
        error === 'not-empty' ? (
          <Alert
            type="error"
            header="This bucket is not empty"
            action={<Button onClick={onEmpty}>Empty bucket</Button>}
          >
            Buckets must be empty before they can be deleted. To delete all
            objects in the bucket, use the empty bucket configuration.
          </Alert>
        ) : (
          error && <Alert type="error">{error}</Alert>
        )
      }
    >
      <Alert type="warning">
        <SpaceBetween size="xs">
          <span>Deleting a bucket cannot be undone.</span>
          <span>
            Bucket names are unique. If you delete a bucket, another AWS user
            can use the name.
          </span>
        </SpaceBetween>
      </Alert>
    </ConfirmModal>
  );
}

export function EmptyBucketModal({
  bucket,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  return (
    <ConfirmModal
      visible={Boolean(bucket)}
      header={`Empty bucket: ${bucket?.name ?? ''}`}
      onDismiss={onDismiss}
      onConfirm={onConfirm}
      confirmLabel="Empty"
      phrase={PERMANENTLY_DELETE}
      inputLabel={`To confirm deletion, type ${PERMANENTLY_DELETE} in the text input field.`}
      busy={busy}
      error={error && <Alert type="error">{error}</Alert>}
    >
      <Alert type="warning">
        Emptying the bucket deletes all objects in the bucket and cannot be
        undone. Objects added to the bucket while the empty bucket action is in
        progress might be deleted.
      </Alert>
    </ConfirmModal>
  );
}

export function DeleteObjectsModal({
  items,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const visible = Boolean(items && items.length);
  return (
    <ConfirmModal
      visible={visible}
      header="Delete objects"
      onDismiss={onDismiss}
      onConfirm={onConfirm}
      confirmLabel="Delete objects"
      phrase={PERMANENTLY_DELETE}
      inputLabel={`To confirm deletion, type ${PERMANENTLY_DELETE} in the text input field.`}
      busy={busy}
      error={error && <Alert type="error">{error}</Alert>}
    >
      <Alert type="warning">
        Deleting the specified objects can&apos;t be undone. Deleting a folder
        deletes every object in it.
      </Alert>
      <Box>
        <Box variant="awsui-key-label">
          Specified objects ({items?.length ?? 0})
        </Box>
        <ul className="s3-delete-list" dir="ltr">
          {(items || []).map((item) => (
            <li key={item.key}>{item.key}</li>
          ))}
        </ul>
      </Box>
    </ConfirmModal>
  );
}

export function CreateFolderModal({
  visible,
  prefix,
  onDismiss,
  onConfirm,
  busy,
  error,
}) {
  const [name, setName] = useState('');
  useEffect(() => {
    if (visible) setName('');
  }, [visible]);
  const invalid = name.includes('/') ? 'Folder names can’t contain "/".' : null;

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header="Create folder"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!name.trim() || Boolean(invalid)}
              loading={busy}
              onClick={() => onConfirm(`${prefix}${name.trim()}/`)}
            >
              Create folder
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box color="text-body-secondary">
          Use folders to group objects in buckets. When you create a folder, S3
          creates an object using the name that you specify followed by a slash
          (/). This object then appears as a folder in the console.
        </Box>
        <FormField
          label="Folder name"
          errorText={invalid}
          description={prefix ? `In: ${prefix}` : undefined}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.detail.value)}
            placeholder="uploads"
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
