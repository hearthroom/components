export function icon(path) {
  return (
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    path +
    '"/></svg>'
  );
}
export const arrows = {
  left: 'M3 10a9 9 0 1 1 3 9 M3 3v7h7',
  right: 'M21 10a9 9 0 1 0-3 9 M21 3v7h-7',
  near: 'M5 10l7 7 7-7M5 4l7 7 7-7M12 17v4',
  away: 'M5 14l7-7 7 7M5 20l7-7 7 7M12 7V3',
  flip: 'M3 9l4-5 4 5M7 5v10a5 5 0 0 0 10 0V5M14 12l3 4 4-4',
};
export const sound = 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  muted = 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6';
export const envelope =
  '<svg width="31" height="25" viewBox="0 0 36 28" aria-hidden="true"><path fill="#e69c52" d="M1 2h34v24H1z"/><path fill="#ffdd97" d="M1 26l17-16 17 16"/><path fill="#fff0ba" d="M1 2h34L18 17z"/><circle cx="18" cy="15" r="6" fill="#c53851"/><path fill="#ffac66" d="M18 11l3 4-3 4-3-4z"/></svg>';
export const portrait =
  '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="39" fill="#241b38"/><path d="M9 74l8-24-5-25L38 9l30 16-6 25 9 24-31 5Z" fill="#d45048"/><path fill="#fcbb83" d="M18 29h44v26L40 70 18 55Z"/><path d="M8 27h64v6H8zM15 27Q15 8 40 7q25 1 25 20z" fill="#ffae32"/><path fill="#ffe499" d="M34 4h12v22H34zM11 25h58v4H11z"/><path stroke="#482339" stroke-width="5" d="M19 36l15 5m12 0 15-5"/><path stroke="#3e2333" stroke-width="4" d="M29 44v6m22-6v6"/><path fill="#fff0c7" d="M14 46l9 9 17-6 17 6 9-9-9 18-17 13-17-13z"/><path fill="#5f2b3e" d="M34 58h12v7H34z"/><path fill="#f39466" d="M40 40l7 13H33z"/></svg>';
