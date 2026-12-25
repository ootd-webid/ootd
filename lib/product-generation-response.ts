import {z} from 'zod';
const audience=z.enum(['men','women','kids','unisex','unknown']);
export const classificationResponse=z.object({category_id:z.uuid(),name:z.string(),source:z.enum(['groq','openai','gemini','keyword']),audience,optimized_name:z.string().max(200).optional(),link_status:z.enum(['not_requested','unavailable','retrieved']).optional()});
export const importProductResponse=z.object({title:z.string().min(1).max(200),description:z.string().max(2400),description_source:z.enum(['ai','local']).optional(),price:z.number().int().positive().max(2147483647).nullable(),link:z.string().max(4096),category:z.string().max(80),source:z.enum(['groq','openai','gemini','local','ai']).optional(),audience});
export const descriptionResponse=z.object({description:z.string().min(1).max(3000),source:z.string(),link_status:z.enum(['not_requested','unavailable','retrieved']).optional(),expanded:z.boolean().optional()});
