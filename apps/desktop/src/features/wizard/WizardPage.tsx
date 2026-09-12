export function WizardPage() {
  return (
    <div className="h-full flex flex-col gap-4 max-w-3xl mx-auto w-full py-8">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold">Boshlang'ich Sozlamalar</h2>
        <p className="text-muted-foreground mt-2">Aqilli jadval dan foydalanishni boshlash uchun ma'lumotlarni kiriting</p>
      </div>
      
      <div className="bg-card border rounded-lg p-8">
        <div className="flex justify-between mb-8">
          {['Muassasa', "O'qituvchilar", 'Guruhlar', 'Fanlar'].map((step, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center ${i === 0 ? 'bg-brand-600 text-white' : 'bg-muted text-muted-foreground'}`}>
                {i + 1}
              </div>
              <span className="text-sm font-medium">{step}</span>
            </div>
          ))}
        </div>
        
        <div className="py-12 flex items-center justify-center text-muted-foreground border-2 border-dashed rounded-lg">
          Wizard formasi joylashadi
        </div>
        
        <div className="mt-8 flex justify-end">
          <button className="px-6 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700">
            Keyingi qadam
          </button>
        </div>
      </div>
    </div>
  );
}
