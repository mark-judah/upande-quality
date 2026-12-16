import AsyncStorage from '@react-native-async-storage/async-storage';

export { secureStorage } from './secure';

export const StorageKeys = {
  cookie: 'cookie',
  instanceUrl: 'instanceurl',
  instanceUrlBackup: 'instanceurl_backup',
  emailBackup: 'email_backup',
  fullName: 'fullname',
  userStation: 'userStation',
  /** {server: station}: each server's configured station, kept through logout and server changes. */
  stationsByServer: 'stationsByServer',
  versionLastReportedOn: 'versionLastReportedOn',
  // Latest app version for which the user tapped "Later" on the update prompt —
  // so we don't nag every launch for the same release.
  updateDismissedVersion: 'updateDismissedVersion',
  userRoles: 'userRoles',
  biometricEnabled: 'biometric_enabled',
  // Password is saved on every successful password login so the biometric flow
  // AND the silent 403-reauth can re-authenticate by feeding it back to the
  // login endpoint. Stored in expo-secure-store (Keychain/Keystore), NOT
  // AsyncStorage — read/written via `secureStorage`, not `storage`. This same
  // key names the legacy plaintext AsyncStorage entry that `getPassword()`
  // migrates from on first read.
  passwordBackup: 'password_backup',
  // Instances this device has signed in to, newest first, for the login
  // screen's picker. Survives sign-out and "Forget this device".
  knownInstances: 'known_instances',
  // '1' once picklists were downloaded with the Bucket Requests download
  // button; shows the clear icon. Reset when that data is cleared.
  bucketRequestsDownloaded: 'bucket_requests_downloaded',
  /** The remote-transfer hub (sales farm), as last reported by the server. */
  transferHub: 'transfer_hub',
  /** { farm: sends buckets } and the sales farms, as last reported by the server. */
  transferFarms: 'transfer_farms',
  /** '1' when Production Settings > Enable Issue Offline was on at the last check. */
  issueOfflineEnabled: 'issue_offline_enabled',
  /** Issue Offline: the OPL last picked, with its delivery date ({ opl, date }). */
  issueOfflineOpl: 'issue_offline_opl',
  // The instance key switched to, for the relaunch that follows a server
  // change: signed in to that instance, the biometric lock is skipped once.
  instanceSwitched: 'instance_switched',
  // Which instance each on-device database file belongs to (see instance-db).
  instanceDbOwners: 'instance_db_owners',
} as const;

export const storage = {
  get: (key: string): Promise<string | null> => AsyncStorage.getItem(key),
  set: (key: string, value: string): Promise<void> => AsyncStorage.setItem(key, value),
  remove: (key: string): Promise<void> => AsyncStorage.removeItem(key),
  async clearExcept(keep: string[]): Promise<void> {
    const allKeys = Object.values(StorageKeys);
    await Promise.all(
      allKeys
        .filter((k) => !keep.includes(k))
        .map((k) => AsyncStorage.removeItem(k)),
    );
  },
};
