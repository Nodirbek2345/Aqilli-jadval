import { create } from 'zustand';

interface AppState {
  institutionId: string | null;
  institutionName: string;
  academicYear: string;
  currentSemester: string;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setInstitution: (id: string, name: string, year: string, semester: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  institutionId: null,
  institutionName: '',
  academicYear: '',
  currentSemester: '',
  sidebarCollapsed: false,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setInstitution: (id, name, year, semester) => set({ institutionId: id, institutionName: name, academicYear: year, currentSemester: semester }),
}));
