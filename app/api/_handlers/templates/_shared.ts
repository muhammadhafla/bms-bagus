import type { z } from 'zod';
import { labelTemplateBodySchema } from '@/lib/label-template/schema';
import type { Json } from '@/types/supabase';

export type LabelTemplateBody = z.infer<typeof labelTemplateBodySchema>;

export function toLabelTemplatePayload(data: LabelTemplateBody) {
  return {
    name: data.name,
    language: data.language,
    content_json: data.content_json as unknown as NonNullable<Json>,
    active: data.active,
  };
}
