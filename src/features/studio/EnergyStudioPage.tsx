import { Navigate } from 'react-router-dom';
import { useFactories } from '@/features/enterprise/useFactories';

/** Energy Studio entry: opens the Studio of the first factory with an interactive model. */
export default function EnergyStudioPage() {
  const factories = useFactories();
  const factory = factories.find((f) => f.studio === 'INTERACTIVE') ?? factories[0];
  return <Navigate to={factory ? `/app/factories/${factory.id}/studio` : '/app/explore'} replace />;
}
