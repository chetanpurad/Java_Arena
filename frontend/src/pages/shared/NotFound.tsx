import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';

export default function NotFound({ inShell }: { inShell?: boolean }) {
  return (
    <div className={inShell ? 'py-10' : 'grid min-h-screen place-items-center'}>
      <EmptyState icon={Compass} title="Page not found" description="The page you are looking for doesn't exist or you don't have access to it."
        action={<Link to="/"><Button variant="primary">Go to home</Button></Link>} />
    </div>
  );
}
