// 날짜는 화면 어디서나 ISO 8601 날짜(YYYY-MM-DD)로 보여준다. 기준은 사용자의 로컬 시간대다.
export function formatIsoDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 파일 이름에는 콜론과 공백을 쓸 수 없어 구분자를 하이픈으로 하고, 같은 분에 낸 풀이가 겹치지 않게 초까지 쓴다.
export function formatFileTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${formatIsoDate(iso)}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function formatIsoDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${formatIsoDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
