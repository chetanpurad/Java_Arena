import { Link } from 'react-router-dom';
import { Button } from '@/components/ui';

/** Page not found: the three digits drop in from above and the zero keeps rocking. */
export default function NotFound({ inShell }: { inShell?: boolean }) {
  return (
    <div className={inShell ? 'py-16' : 'grid min-h-screen place-items-center'}>
      <div className="px-6 text-center">
        <div className="select-none text-[6rem] font-extrabold leading-none tracking-[-0.05em] sm:text-[9rem]" aria-hidden>
          <span className="drop-in">4</span>
          <span className="drop-in" style={{ animationDelay: '140ms' }}><span className="tilt marker">0</span></span>
          <span className="drop-in" style={{ animationDelay: '280ms' }}>4</span>
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">Page not found</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-dim">The page you are looking for doesn't exist or you don't have access to it.</p>
        <div className="mt-6"><Link to="/"><Button variant="primary">Go to home</Button></Link></div>
      </div>
    </div>
  );
}
