import type { Request, Response, NextFunction, RequestHandler } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'ERROR',
    public extra?: any,
  ) {
    super(message);
  }
}
export const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) =>
    fn(req, res, next).catch(next);

export function ageBand(age: number | null | undefined): string {
  if (age == null) return '미상';
  if (age < 25) return '19-24';
  if (age < 30) return '25-29';
  return '30-34';
}
export function regionOf(residence: string | null | undefined): string {
  if (!residence) return '미상';
  for (const r of ['충남', '대전', '세종', '서울', '경기', '충북']) if (residence.includes(r)) return r;
  if (residence.includes('충청남도')) return '충남';
  if (residence.includes('충청북도')) return '충북';
  return '기타';
}
