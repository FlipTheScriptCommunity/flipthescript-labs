import React, { useState } from 'react';
import Wizard from '@cloudscape-design/components/wizard';
import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import SegmentedControl from '@cloudscape-design/components/segmented-control';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Textarea from '@cloudscape-design/components/textarea';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Alert from '@cloudscape-design/components/alert';
import Table from '@cloudscape-design/components/table';
import Box from '@cloudscape-design/components/box';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import {
  INLINE_POLICY_TEMPLATE,
  summarizePolicy,
  validateName,
  validatePolicyDocument,
} from '../roles';

const list = (items) => (
  <div className="iam-list">
    {items.map((x) => (
      <div key={x}>{x}</div>
    ))}
  </div>
);

export const PolicySummary = ({ doc }) => (
  <Table
    variant="embedded"
    items={summarizePolicy(doc)}
    trackBy="key"
    columnDefinitions={[
      {
        id: 'effect',
        header: 'Effect',
        cell: (s) =>
          s.effect === 'Deny' ? (
            <StatusIndicator type="error">Deny</StatusIndicator>
          ) : (
            <StatusIndicator type="success">Allow</StatusIndicator>
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: (s) =>
          list(s.notAction ? s.actions.map((a) => `NOT ${a}`) : s.actions),
      },
      { id: 'resources', header: 'Resources', cell: (s) => list(s.resources) },
      {
        id: 'condition',
        header: 'Request condition',
        cell: (s) => s.condition || 'None',
      },
    ]}
    empty={<Box textAlign="center">No statements</Box>}
  />
);

// Role → Add permissions → Create inline policy (or open an existing inline
// policy to edit it): the JSON policy editor, then name + review.
export default function InlinePolicyEditor({
  role,
  existing,
  onCancel,
  onSave,
}) {
  const [step, setStep] = useState(0);
  const [text, setText] = useState(
    existing
      ? JSON.stringify(existing.document, null, 2)
      : INLINE_POLICY_TEMPLATE,
  );
  const [problems, setProblems] = useState([]);
  const [name, setName] = useState(existing?.name || '');
  const [nameError, setNameError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [doc, setDoc] = useState(null);

  const navigate = ({ detail }) => {
    if (detail.requestedStepIndex > step) {
      const { doc: parsed, errors } = validatePolicyDocument(text);
      setProblems(errors);
      if (errors.length) return;
      setDoc(parsed);
    }
    setSaveError(null);
    setStep(detail.requestedStepIndex);
  };

  const submit = async () => {
    const err = existing ? null : validateName(name, 'Policy name');
    if (!existing && role.inline.some((p) => p.name === name)) {
      setNameError(`A policy named ${name} already exists on this role.`);
      return;
    }
    setNameError(err);
    if (err) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(name, doc);
    } catch (e) {
      setSaveError(e.message || String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Wizard
      activeStepIndex={step}
      onNavigate={navigate}
      onCancel={onCancel}
      onSubmit={submit}
      isLoadingNextStep={saving}
      i18nStrings={{
        stepNumberLabel: (n) => `Step ${n}`,
        collapsedStepsLabel: (n, total) => `Step ${n} of ${total}`,
        navigationAriaLabel: 'Steps',
        cancelButton: 'Cancel',
        previousButton: 'Previous',
        nextButton: 'Next',
        submitButton: existing ? 'Save changes' : 'Create policy',
      }}
      steps={[
        {
          title: existing ? 'Modify permissions' : 'Specify permissions',
          description:
            'Add permissions by writing a policy in JSON: each statement says which Actions are allowed (or denied) on which Resources.',
          content: (
            <Container
              header={
                <Header
                  variant="h2"
                  actions={
                    <SegmentedControl
                      selectedId="json"
                      label="Editor"
                      onChange={() => undefined}
                      options={[
                        { id: 'visual', text: 'Visual', disabled: true },
                        { id: 'json', text: 'JSON' },
                      ]}
                    />
                  }
                >
                  Policy editor
                </Header>
              }
            >
              <SpaceBetween size="m">
                <div className="iam-editor">
                  <Textarea
                    value={text}
                    rows={20}
                    spellcheck={false}
                    ariaLabel="Policy JSON"
                    onChange={({ detail }) => {
                      setText(detail.value);
                      setProblems([]);
                    }}
                  />
                </div>
                {problems.length > 0 && (
                  <Alert
                    type="error"
                    header={`Fix ${problems.length} error${problems.length > 1 ? 's' : ''} to continue`}
                  >
                    <ul className="iam-problems">
                      {problems.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </Alert>
                )}
              </SpaceBetween>
            </Container>
          ),
        },
        {
          title: existing ? 'Review and save' : 'Review and create',
          content: (
            <SpaceBetween size="l">
              {saveError && (
                <Alert type="error" header="Could not save the policy">
                  {saveError}
                </Alert>
              )}
              <Container header={<Header variant="h2">Policy details</Header>}>
                <FormField
                  label="Policy name"
                  description="Enter a meaningful name to identify this policy."
                  constraintText="Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters."
                  errorText={nameError}
                >
                  <Input
                    value={name}
                    disabled={Boolean(existing)}
                    placeholder="read-public-only"
                    onChange={({ detail }) => {
                      setName(detail.value);
                      setNameError(null);
                    }}
                  />
                </FormField>
              </Container>
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Permissions defined in this policy document."
                  >
                    Permissions defined in this policy
                  </Header>
                }
              >
                {doc && <PolicySummary doc={doc} />}
              </Container>
            </SpaceBetween>
          ),
        },
      ]}
    />
  );
}
