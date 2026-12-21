import { Link } from 'react-router-dom';
import { Button } from '@/components/ui';
import { Tilt } from '@/components/motion';

/** Page not found: three thick 3D digits that turn slowly and lean toward the mouse. */
export default function NotFound({ inShell }: { inShell?: boolean }) {
  return (
    <div className={inShell ? 'py-16' : 'grid min-h-screen place-items-center'}>
      <div className="px-6 text-center">
        <Tilt max={18} className="mx-auto inline-block select-none px-8 py-2 text-[6rem] font-extrabold leading-none tracking-[-0.02em] sm:text-[9rem]" style={{ perspective: 800 }} aria-hidden>
          <span className="digit-turn marker">4</span>
          <span className="digit-turn marker mx-3" style={{ animationDelay: '-1400ms' }}>0</span>
          <span className="digit-turn marker" style={{ animationDelay: '-2800ms' }}>4</span>
        </Tilt>
        <h1 className="mt-6 text-2xl font-extrabold">Page not found</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-dim">The page you are looking for doesn't exist or you don't have access to it.</p>
        <div className="mt-6"><Link to="/"><Button variant="accent">Go to home</Button></Link></div>
      </div>
    </div>
  );
}
