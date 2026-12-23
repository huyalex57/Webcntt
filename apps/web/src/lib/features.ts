/**
 * Feature flags controlling visible user flows in the web frontend.
 * Set a flag to `false` to hide the corresponding flow from navigation,
 * routing, and UI entry points without removing underlying code.
 */
export const FEATURE_FLAGS: {
  lecturerFlow: boolean;
  examsFlow: boolean;
} = {
  lecturerFlow: false,
  examsFlow: false,
};
