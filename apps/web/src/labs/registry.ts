import type { LabDefinition } from './types';
import { imageInfoLab } from './image-info';
import { ec2LeastPrivilegeLab } from './ec2-least-privilege';

// The code side of each lab listed in src/data/tracks.ts: its tasks and
// checks. Keyed by lab id.
const labs: Record<string, LabDefinition> = {
  [imageInfoLab.id]: imageInfoLab,
  [ec2LeastPrivilegeLab.id]: ec2LeastPrivilegeLab,
};

export const getLabDefinition = (labId: string) => labs[labId];
