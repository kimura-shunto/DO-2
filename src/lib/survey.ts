/** 2 か月単位の固定バケット: 1–2 月、3–4 月 … */
export function surveyBucket(date: string): string {
  const [y, m] = date.split('-').map(Number);
  const start = m % 2 === 1 ? m : m - 1;
  return `${y}-${String(start).padStart(2, '0')}`;
}
export function bucketLabel(bucket: string): string {
  const [y, m] = bucket.split('-').map(Number);
  return `${y}年${m}–${m + 1}月`;
}
