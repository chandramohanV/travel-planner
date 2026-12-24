// Reusable instruction lists.
import { z } from 'zod';
import { instructionFields, MAX_INSTRUCTIONS_PER_STOP } from './trip';

export const MAX_LISTS = 100;

export const listItemSchema = z.object({
  text: instructionFields.shape.text,
  detail: instructionFields.shape.detail.default(null),
  moment: instructionFields.shape.moment.default('arrival'),
  mustKnow: instructionFields.shape.mustKnow.default(false),
  mapUrl: instructionFields.shape.mapUrl.default(null),
});
export const listSchema = z.object({
  name: z.string().trim().min(1, 'Give the list a name.').max(200),
  items: z.array(listItemSchema).min(1, 'Add at least one instruction.').max(MAX_INSTRUCTIONS_PER_STOP),
});

export type ListItem = z.infer<typeof listItemSchema>;
export type ListInput = z.infer<typeof listSchema>;
export type InstructionList = ListInput & { id: string };
