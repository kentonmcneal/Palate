const mockGetUser = jest.fn();
const mockRpc = jest.fn();
jest.mock('../supabase', () => ({ supabase: { auth: { getUser: (...args: unknown[]) => mockGetUser(...args) }, rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../analytics', () => ({ track: jest.fn() }));
import { __resetUsernameGate, setUsernameGateAccount } from '../username-gate';
import { prepareInviteMessage, shareText, INVITE_URL } from '../invite';
const signedIn = (id='account-a') => ({ data: { user: { id } } });
beforeEach(() => { __resetUsernameGate(); setUsernameGateAccount("account-a"); mockGetUser.mockReset().mockResolvedValue(signedIn()); mockRpc.mockReset().mockResolvedValue({data:[{code:'K7M4PQ',joined:2}],error:null}); });
test('authenticated invite preserves context and gives an explicit install/redemption handoff', async () => {
  const message = await prepareInviteMessage('My first visit!');
  expect(message.startsWith('My first visit!\n\n')).toBe(true);
  expect(message).toContain(INVITE_URL);
  expect(message).toContain('Invite code: K7M4PQ');
  expect(message).toContain('open Profile');
  expect(message).toContain('Someone invite you? Enter their code');
  expect(message).toContain('optional');
  expect(message).not.toContain('?ref=');
  expect(mockRpc).toHaveBeenCalledWith('invite_summary');
});
test('signed out can still share installation without looking up a code', async () => {
  mockGetUser.mockResolvedValue({data:{user:null}});
  const message = await prepareInviteMessage();
  expect(message).toContain(INVITE_URL); expect(message).not.toContain('Invite code:');
  expect(mockRpc).not.toHaveBeenCalled();
});
test.each(['rpc-error','transport-error','no-code'])('lookup %s retains useful installation text', async (failure) => {
  if(failure==='rpc-error') mockRpc.mockResolvedValue({data:null,error:{message:'offline'}});
  else if(failure==='transport-error') mockRpc.mockRejectedValue(Error('offline'));
  else mockRpc.mockResolvedValue({data:[],error:null});
  const message=await prepareInviteMessage('Join me');
  expect(message).toContain('Join me'); expect(message).toContain(INVITE_URL);
  expect(message).not.toContain('Invite code:'); expect(message).not.toMatch(/auto.credit/i);
});
test('account switch during lookup cannot expose previous account invite code', async () => {
  mockGetUser.mockResolvedValueOnce(signedIn()).mockResolvedValueOnce(signedIn('account-b'));
  expect(await prepareInviteMessage()).not.toContain('K7M4PQ');
});
test('legacy shareText uses the same explicit optional redemption instructions', () => {
  const message=shareText('K7M4PQ','Pat');
  expect(message).toContain('Pat is on'); expect(message).toContain(INVITE_URL);
  expect(message).toContain('open Profile'); expect(message).toContain('optional');
});

test('A to B to A cannot use a code returned during the intervening account', async () => {
  let resolve!: (value: unknown) => void;
  mockRpc.mockImplementation(()=>new Promise(r=>{resolve=r}));
  const pending=prepareInviteMessage();
  await Promise.resolve();
  expect(mockRpc).toHaveBeenCalledTimes(1);
  setUsernameGateAccount('account-b'); setUsernameGateAccount('account-a');
  resolve({data:[{code:'BCODE2'}],error:null});
  const message=await pending;
  expect(message).toContain(INVITE_URL); expect(message).not.toContain('Invite code:');
});
test('signout during lookup falls back to installation only', async () => {
  mockRpc.mockImplementation(async()=>{setUsernameGateAccount(null);return {data:[{code:'K7M4PQ'}],error:null}});
  expect(await prepareInviteMessage()).not.toContain('Invite code:');
});
