export function GenieMascotAvatar({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <div
      className={`neu-button shrink-0 overflow-hidden rounded-full bg-white p-0.5 ${className}`}
    >
      <img
        src="/genie-logo.png"
        alt="Twiggy Genie"
        className="h-full w-full rounded-full object-contain"
      />
    </div>
  );
}

export function UserGenderAvatar({
  gender,
  className = 'h-9 w-9',
}: {
  gender: 'male' | 'female';
  className?: string;
}) {
  const src = gender === 'female' ? '/avatar-female.jpg' : '/avatar-male.jpg';
  const label = gender === 'female' ? 'Female Avatar' : 'Male Avatar';

  return (
    <div
      className={`neu-button shrink-0 overflow-hidden rounded-full bg-[#EFEAF9] p-0.5 ${className}`}
      title={label}
    >
      <img
        src={src}
        alt={label}
        className="h-full w-full rounded-full object-cover object-top"
      />
    </div>
  );
}
