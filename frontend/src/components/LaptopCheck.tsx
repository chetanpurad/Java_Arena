/**
 * "Check my laptop": compiles and runs a small Java program in this browser, so a student knows before the examination
 * that Run Code will be fast here. The answer is only shown to the student; nothing is sent or stored.
 */
import { useState } from 'react';
import { Laptop } from 'lucide-react';
import { checkLaptop, type LaptopResult } from '@/lib/java';
import { Alert, Button, Card } from './ui';

const MESSAGE: Record<LaptopResult, { tone: 'success' | 'warning'; title: string; text: string }> = {
  ready: { tone: 'success', title: 'Your laptop is ready', text: 'Java works in this browser. Use this same laptop and browser for the examination.' },
  browser: { tone: 'warning', title: 'Please update your browser', text: 'Java does not start in this browser. Install the latest Chrome or Edge, open this page there and check again.' },
  memory: { tone: 'warning', title: 'This device has too little memory', text: 'You can still take the examination, but Run Code will be slower. Use a laptop with 4 GB of memory or more if you can.' },
  network: { tone: 'warning', title: 'Java could not be downloaded', text: 'Check your internet connection, then press the button again.' },
  slow: { tone: 'warning', title: 'The check took too long', text: 'Close other programs and browser tabs, then press the button again.' },
};

export default function LaptopCheck() {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<LaptopResult | null>(null);
  const check = async () => {
    setChecking(true);
    setResult(null);
    setResult(await checkLaptop().catch(() => 'browser' as const));
    setChecking(false);
  };
  const message = result && MESSAGE[result];
  return (
    <Card className="mb-8 p-5">
      <div className="flex flex-wrap items-center gap-4">
        <Laptop className="h-6 w-6 shrink-0 text-accent-text" aria-hidden />
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[0.95rem] font-semibold">Is your laptop ready for coding examinations?</h2>
          <p className="mt-0.5 text-[0.8125rem] text-dim">Runs a small Java program here. You do not need to install Java. The first check can take up to a minute.</p>
        </div>
        <Button icon={Laptop} loading={checking} onClick={check}>{checking ? 'Checking...' : result ? 'Check again' : 'Check my laptop'}</Button>
      </div>
      {message && <Alert tone={message.tone} title={message.title} className="mt-4">{message.text}{result !== 'ready' && result !== 'memory' && ' You can still take the examination; Run Code will use the server and be slower.'}</Alert>}
    </Card>
  );
}
