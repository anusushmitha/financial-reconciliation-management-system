import React from 'react';
import { Outlet } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { ShinyText } from '../components/reactbits/ShinyText';
import { BorderBeam } from '../components/reactbits/BorderBeam';

export const AuthLayout: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#070B14',
        backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.10) 1px, transparent 1px), radial-gradient(at 15% 15%, rgba(29, 78, 216, 0.24) 0px, transparent 52%), radial-gradient(at 85% 85%, rgba(15, 118, 110, 0.14) 0px, transparent 50%)',
        backgroundSize: '26px 26px, 100% 100%, 100% 100%',
        padding: '24px',
        position: 'relative',
      }}
    >
      <div style={{ width: '100%', maxWidth: '456px', position: 'relative', zIndex: 1 }}>
        {/* Brand header */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              boxShadow: '0 12px 28px -4px rgba(37, 99, 235, 0.45)',
              marginBottom: '14px',
            }}
          >
            <Shield size={27} />
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
            <ShinyText text="LENDGUARD AI" speed={3} />
          </h1>
          <p style={{ fontSize: '13px', color: '#94A3B8', marginTop: '6px', letterSpacing: '0.01em' }}>
            Intelligent Financial Transaction Reconciliation &amp; Exception Management
          </p>
        </div>

        {/* Card for child form with React Bits BorderBeam */}
        <div
          className="card"
          style={{
            backgroundColor: '#FFFFFF',
            padding: '34px',
            borderRadius: '16px',
            border: '1px solid rgba(228, 231, 236, 0.9)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.55)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <BorderBeam size={260} duration={8} colorFrom="#2563EB" colorTo="#38BDF8" borderWidth={2} />
          <Outlet />
        </div>

        {/* Security footer */}
        <div style={{ textAlign: 'center', marginTop: '24px', fontSize: '12px', color: '#64748B' }}>
          <span>Deterministic rule engine • Dual-control advisory AI • SOC2 compliant architecture</span>
        </div>
      </div>
    </div>
  );
};
