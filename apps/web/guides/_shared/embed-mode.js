// A guide embedded in a lab page (?mode=lab) is just a console the student
// works in: its guided tour doesn't open by itself (Help still opens it),
// and it doesn't scroll the outer page.
export const IN_LAB =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('mode') === 'lab';
