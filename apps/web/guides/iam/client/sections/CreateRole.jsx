import React, { useState } from 'react';
import Wizard from '@cloudscape-design/components/wizard';
import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import Tiles from '@cloudscape-design/components/tiles';
import FormField from '@cloudscape-design/components/form-field';
import Select from '@cloudscape-design/components/select';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Input from '@cloudscape-design/components/input';
import Textarea from '@cloudscape-design/components/textarea';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Table from '@cloudscape-design/components/table';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import PolicyPicker from './PolicyPicker';
import { SERVICES, trustPolicyFor, validateName } from '../roles';

const ENTITY_TYPES = [
  {
    value: 'service',
    label: 'AWS service',
    description:
      'Allow AWS services like EC2, Lambda, or others to perform actions in this account.',
  },
  {
    value: 'account',
    label: 'AWS account',
    description:
      'Allow entities in other AWS accounts belonging to you or a 3rd party to perform actions in this account.',
    disabled: true,
  },
  {
    value: 'web',
    label: 'Web identity',
    description:
      'Allows users federated by the specified external web identity provider to assume this role.',
    disabled: true,
  },
  {
    value: 'saml',
    label: 'SAML 2.0 federation',
    description:
      'Allow users federated with SAML 2.0 from a corporate directory to perform actions in this account.',
    disabled: true,
  },
  {
    value: 'custom',
    label: 'Custom trust policy',
    description:
      'Create a custom trust policy to enable others to perform actions in this account.',
    disabled: true,
  },
];

export const JsonBlock = ({ value }) => (
  <pre className="iam-json">{JSON.stringify(value, null, 2)}</pre>
);

// IAM → Roles → Create role: trusted entity, permissions, then name + review.
export default function CreateRole({
  policies,
  policiesLoading,
  policiesError,
  onCancel,
  onCreate,
}) {
  const [step, setStep] = useState(0);
  const [service, setService] = useState(null);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState({});
  const [creating, setCreating] = useState(false);

  const serviceInfo = SERVICES.find((s) => s.value === service);
  const chosen = (policies || []).filter((p) => selected.includes(p.arn));

  const navigate = ({ detail }) => {
    const to = detail.requestedStepIndex;
    if (to > step && step === 0 && !service) {
      setErrors({ service: 'Choose a service or use case.' });
      return;
    }
    setErrors({});
    setStep(to);
  };

  const submit = async () => {
    const nameError = validateName(name);
    if (nameError) {
      setErrors({ name: nameError });
      return;
    }
    setCreating(true);
    setErrors({});
    try {
      await onCreate({ name, description, service, policyArns: selected });
    } catch (e) {
      setErrors({ submit: e.message || String(e) });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Wizard
      activeStepIndex={step}
      onNavigate={navigate}
      onCancel={onCancel}
      onSubmit={submit}
      isLoadingNextStep={creating}
      i18nStrings={{
        stepNumberLabel: (n) => `Step ${n}`,
        collapsedStepsLabel: (n, total) => `Step ${n} of ${total}`,
        navigationAriaLabel: 'Steps',
        cancelButton: 'Cancel',
        previousButton: 'Previous',
        nextButton: 'Next',
        submitButton: 'Create role',
      }}
      steps={[
        {
          title: 'Select trusted entity',
          content: (
            <SpaceBetween size="l">
              <Container
                header={<Header variant="h2">Trusted entity type</Header>}
              >
                <Tiles
                  value="service"
                  items={ENTITY_TYPES}
                  columns={3}
                  onChange={() => undefined}
                />
              </Container>
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Allow an AWS service like EC2 or Lambda to perform actions in this account."
                  >
                    Use case
                  </Header>
                }
              >
                <SpaceBetween size="m">
                  <FormField
                    label="Service or use case"
                    errorText={errors.service}
                  >
                    <Select
                      placeholder="Choose a service or use case"
                      selectedOption={
                        serviceInfo
                          ? {
                              value: serviceInfo.value,
                              label: serviceInfo.label,
                            }
                          : null
                      }
                      options={SERVICES.map((s) => ({
                        value: s.value,
                        label: s.label,
                      }))}
                      onChange={({ detail }) => {
                        setService(detail.selectedOption.value);
                        setErrors({});
                      }}
                    />
                  </FormField>
                  {serviceInfo && (
                    <FormField
                      label="Use case"
                      description={`Choose a use case for the specified service.`}
                    >
                      <RadioGroup
                        value={serviceInfo.value}
                        onChange={() => undefined}
                        items={[
                          {
                            value: serviceInfo.value,
                            label: serviceInfo.useCase,
                            description: serviceInfo.description,
                          },
                        ]}
                      />
                    </FormField>
                  )}
                </SpaceBetween>
              </Container>
            </SpaceBetween>
          ),
        },
        {
          title: 'Add permissions',
          content: (
            <PolicyPicker
              policies={policies}
              loading={policiesLoading}
              error={policiesError}
              selected={selected}
              onChange={setSelected}
            />
          ),
        },
        {
          title: 'Name, review, and create',
          content: (
            <SpaceBetween size="l">
              {errors.submit && (
                <Alert type="error" header="Could not create the role">
                  {errors.submit}
                </Alert>
              )}
              <Container header={<Header variant="h2">Role details</Header>}>
                <SpaceBetween size="m">
                  <FormField
                    label="Role name"
                    description="Enter a meaningful name to identify this role."
                    constraintText="Maximum 64 characters. Use alphanumeric and '+=,.@-_' characters."
                    errorText={errors.name}
                  >
                    <Input
                      value={name}
                      placeholder="app-server-role"
                      onChange={({ detail }) => {
                        setName(detail.value);
                        setErrors({});
                      }}
                    />
                  </FormField>
                  <FormField
                    label="Description"
                    description="Add a short explanation for this role."
                  >
                    <Textarea
                      value={description}
                      rows={2}
                      onChange={({ detail }) => setDescription(detail.value)}
                    />
                  </FormField>
                </SpaceBetween>
              </Container>
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Trust policy: who is allowed to use (assume) this role."
                  >
                    Step 1: Select trusted entities
                  </Header>
                }
              >
                {service ? <JsonBlock value={trustPolicyFor(service)} /> : '-'}
              </Container>
              <Table
                variant="container"
                header={
                  <Header variant="h2" counter={`(${chosen.length})`}>
                    Step 2: Add permissions
                  </Header>
                }
                items={chosen}
                trackBy="arn"
                columnDefinitions={[
                  { id: 'name', header: 'Policy name', cell: (p) => p.name },
                  { id: 'type', header: 'Type', cell: (p) => p.type },
                  {
                    id: 'as',
                    header: 'Attached as',
                    cell: () => 'Permissions policy',
                  },
                ]}
                empty={
                  <Box textAlign="center" color="inherit">
                    No permissions policies
                  </Box>
                }
              />
            </SpaceBetween>
          ),
        },
      ]}
    />
  );
}
