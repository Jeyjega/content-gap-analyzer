import Link from 'next/link';
import LoginButton from '@/components/LoginButton';
import EmailAuthForm from '@/components/EmailAuthForm';

export default function LoginPage() {
    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#080809] text-white relative overflow-hidden selection:bg-[#10B981]/30 selection:text-white px-4 py-8">

            {/* Back Navigation */}
            <Link
                href="/"
                className="fixed top-5 left-5 z-20 inline-flex items-center gap-2 bg-[#0D1117]/90 border border-white/10 px-3.5 py-2 rounded-none font-mono text-[10px] uppercase tracking-widest text-slate-300 hover:border-[#10B981] hover:text-[#10B981] transition-colors backdrop-blur-md"
            >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                <span>Back</span>
            </Link>

            {/* Subtle Emerald Ambient Glow */}
            <div className="absolute inset-0 w-full h-full pointer-events-none">
                <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#10B981]/10 rounded-full blur-[120px]" />
                <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500/5 rounded-full blur-[120px]" />
                <div className="absolute inset-0 bg-[url('/grid.svg')] opacity-[0.02]" />
            </div>

            <div className="w-full max-w-[420px] relative z-10 animate-scale-in">
                {/* Brand Header */}
                <div className="text-center mb-5">
                    <Link
                        href="/"
                        className="inline-block font-display text-xl font-bold tracking-tighter uppercase text-white hover:text-[#10B981] transition-colors"
                    >
                        GapGens
                    </Link>
                </div>

                {/* Main Card */}
                <div className="bg-[#0D1117] border border-white/10 rounded-none p-6 sm:p-8 shadow-2xl">

                    {/* Header Section */}
                    <div className="text-center mb-6">
                        <div className="w-11 h-11 bg-[#10B981]/10 border border-[#10B981]/40 rounded-none flex items-center justify-center text-[#10B981] mx-auto mb-4">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                            </svg>
                        </div>
                        <span className="inline-block font-mono text-[10px] uppercase tracking-[0.2em] text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-2.5 py-1 mb-2.5">
                            Authentication
                        </span>
                        <h1 className="text-2xl font-display font-bold text-white uppercase tracking-tight">
                            Welcome Back
                        </h1>
                        <p className="font-mono text-[11px] uppercase tracking-widest text-slate-400 mt-1.5">
                            Sign in to your account
                        </p>
                    </div>

                    {/* Action Section */}
                    <div className="space-y-4">
                        <LoginButton />

                        <div className="relative flex items-center py-1">
                            <div className="flex-grow border-t border-white/10" />
                            <span className="flex-shrink-0 mx-3 font-mono text-[10px] text-slate-500 uppercase tracking-widest">
                                Or continue with
                            </span>
                            <div className="flex-grow border-t border-white/10" />
                        </div>

                        <EmailAuthForm />

                        {/* Security Note */}
                        <div className="flex items-center justify-center gap-2 font-mono text-[10px] uppercase tracking-wider text-slate-500 pt-1">
                            <svg className="w-3.5 h-3.5 text-[#10B981]/70 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                            </svg>
                            <span>Encrypted session. Your data stays private.</span>
                        </div>
                    </div>

                    {/* Footer Terms */}
                    <div className="mt-5 pt-4 border-t border-white/10 text-center">
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                            By continuing, you agree to our{' '}
                            <Link href="/terms" className="text-slate-400 hover:text-[#10B981] underline transition-colors">
                                Terms of Service
                            </Link>{' '}
                            and{' '}
                            <Link href="/privacy-policy" className="text-slate-400 hover:text-[#10B981] underline transition-colors">
                                Privacy Policy
                            </Link>.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
