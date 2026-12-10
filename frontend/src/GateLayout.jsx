import { CircularProgress } from '@mui/material';
import { useContext } from 'react';
import { Outlet } from 'react-router-dom';
import { AuthContext } from './contexts.js';
import Gate from './Gate.jsx';

function GateLayout() {
  const { gateUnlocked, gateChecking } = useContext(AuthContext);

  if (gateChecking) {
    return (
      <div className="main arcane">
        <div className="content" style={{ display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </div>
      </div>
    );
  }

  if (!gateUnlocked) {
    return <Gate />;
  }

  return <Outlet />;
}

export default GateLayout;
