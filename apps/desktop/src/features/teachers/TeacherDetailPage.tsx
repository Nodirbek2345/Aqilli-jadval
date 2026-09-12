import { useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export function TeacherDetailPage() {
  const { id } = useParams();
  
  return (
    <div className="h-full flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <Link to="/teachers" className="p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h2 className="text-2xl font-bold">O'qituvchi ma'lumoti</h2>
      </div>
      
      <div className="bg-card border rounded-lg p-6">
        <p className="text-muted-foreground">ID: {id}</p>
        <p className="mt-4">Ma'lumotlar yuklanmoqda...</p>
      </div>
    </div>
  );
}
