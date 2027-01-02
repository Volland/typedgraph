/** The place whose whole file is shown instead of a part of it. Any path of the page can ask for that, and the source pane shows it. */
let place = $state<string | null>(null);

export const isWhole = (at: string): boolean => place === at;
export function showWhole(at: string, whole: boolean): void {
  if (whole) place = at;
  else if (place === at) place = null;
}
