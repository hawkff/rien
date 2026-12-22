import { z } from '@hono/zod-openapi';

export const JWTPayloadSchema = z.object({ id: z.string(), iat: z.number() });
export type JWTPayload = z.infer<typeof JWTPayloadSchema>;

export const SecondsSchema = z.object({ seconds: z.number() });
export const SwitchRepeatSchema = z.object({ iteration: z.number() });
export const SetVolumeSchema = z.object({ volume: z.number() });
export const SetFullscreenSchema = z.object({ state: z.boolean() });
export const SearchSchema = z.object({
  query: z.string(),
  params: z.string().optional(),
  continuation: z.string().optional(),
});
