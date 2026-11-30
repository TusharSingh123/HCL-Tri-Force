import '@testing-library/jest-dom/vitest';
import { beforeEach } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('apptrack_use_mock', 'true');
});
