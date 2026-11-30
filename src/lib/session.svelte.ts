/** No sign-in in this prototype: every visitor is the same local guest. */
export const session = {
  profile: { id: 'guest', display_name: 'friend', flags: [] as string[] },
  async refreshProfile() {},
}
