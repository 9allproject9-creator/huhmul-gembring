// 아주 작은 이벤트 통로: 미션·효과가 서로 소식을 주고받아요
const map = new Map();
export function on(name, fn) {
  if (!map.has(name)) map.set(name, []);
  map.get(name).push(fn);
}
export function emit(name, ...args) {
  for (const fn of map.get(name) ?? []) fn(...args);
}
