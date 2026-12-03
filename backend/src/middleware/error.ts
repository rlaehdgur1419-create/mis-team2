import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../common/http.js';

/** 공통 오류 응답 {error:{code,message,...}} — 민감정보·스택은 응답에 넣지 않는다(FR-017) */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.extra ?? {}) } });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION',
        message: '입력값을 확인해 주세요',
        fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }
  if (err?.type === 'entity.parse.failed')
    return res.status(400).json({ error: { code: 'BAD_JSON', message: '요청 형식이 올바르지 않아요' } });
  console.error('[error]', err?.code ?? '', err?.message);
  res.status(500).json({ error: { code: 'INTERNAL', message: '일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' } });
};
