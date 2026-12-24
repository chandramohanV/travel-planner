// Navigates only while the screen that asked is still open: a slow save must not pull the owner back.
import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

export function useScreenNavigate() {
  const navigate = useNavigate();
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  return useCallback(
    (to: string) => {
      if (isOpen.current) void navigate(to, { replace: true });
    },
    [navigate],
  );
}
