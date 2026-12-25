import Link from "next/link";
export const PeopleNav = () => <nav aria-label="People pages" className="mb-4 flex flex-wrap gap-2 text-sm"><Link className="btn" href="/app/people">Directory and leave</Link><Link className="btn" href="/app/people/attendance">Attendance</Link><Link className="btn" href="/app/people/roster">Roster</Link></nav>;
