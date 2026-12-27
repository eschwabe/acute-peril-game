let last = 0;

/** A number for a new thing in the arena, so both browsers can name it. It fits 16 bits. */
export function nextId(): number {
  last = (last % 0xffff) + 1;
  return last;
}
