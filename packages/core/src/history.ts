/**
 * Wording for a dead link that the Wayback Machine never captured
 * (`Evidence.archiveHistory === 'never-captured'`). Every surface shows this
 * sentence as is. A page with no capture may still have been real, so no
 * surface calls such a link invented or fake. Browser-safe.
 */
export const NO_HISTORY_SENTENCE = "No record that this page ever existed.";

/**
 * Wording for a page that could not be compared because the Wayback Machine
 * did not answer (`Evidence.seanceNotRun`). Without it, a weaker verdict
 * looks like the full result.
 */
export const ARCHIVE_UNAVAILABLE_SENTENCE = "Not compared with an archived copy: the Wayback Machine did not answer.";
