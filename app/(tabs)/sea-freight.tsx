import { useTenant } from '@/src/core/tenant/tenant-context';
import { PendingScreen } from '@/src/core/ui/PendingScreen';
import { KarenSeaFreightScreen } from '@/src/tenants/karen/features/sea-freight/SeaFreightScreen';

export default function SeaFreightRoute() {
  const { tenant } = useTenant();
  if (tenant !== 'Karen' && tenant !== 'Demo') {
    return <PendingScreen feature="Sea Freight" tenant={tenant} />;
  }
  return <KarenSeaFreightScreen />;
}
