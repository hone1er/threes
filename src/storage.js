// localStorage throws when site data is blocked. The game works without it.
export const storage = {
  get(key) {
    try {
      return window.localStorage.getItem(`threes:${key}`);
    } catch (error) {
      return null;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(`threes:${key}`, value);
    } catch (error) {
      // not saved, nothing else to do
    }
  },
  remove(key) {
    try {
      window.localStorage.removeItem(`threes:${key}`);
    } catch (error) {
      // nothing was saved
    }
  },
};
