const mockInvoke = jest.fn();
jest.mock('../supabase', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));
import { nearbyRestaurantsDetailed, searchRestaurantsDetailed } from '../places';
const routes = [() => searchRestaurantsDetailed('coffee'), () => nearbyRestaurantsDetailed(40, -75)];
beforeEach(() => mockInvoke.mockReset());
describe.each(routes)('Places response boundary %p', run => {
  test.each([null, undefined, {}, { places: null }, { places: 'bad' }, { places: [], degraded: 'true' }, { places: [], degraded: null }])('malformed success is not reported as no restaurants: %p', async data => {
    mockInvoke.mockResolvedValue({data, error:null});
    await expect(run()).rejects.toThrow('temporarily_unavailable');
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });
  test.each([true, false, undefined])('preserves explicit empty result and degraded=%p', async degraded => {
    mockInvoke.mockResolvedValue({data:{places:[], degraded}, error:null});
    await expect(run()).resolves.toEqual({places:[], degraded:degraded === true});
  });
  test('retains usable cached rows with degraded status', async () => {
    const places=[{google_place_id:'p1', name:'Example Cafe'}];
    mockInvoke.mockResolvedValue({data:{places, degraded:true}, error:null});
    await expect(run()).resolves.toEqual({places, degraded:true});
  });
});
