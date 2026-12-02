'use client';

import { ArrowLeft, Bell, HomeIcon, Shield, User, ChevronDown, LayoutDashboard, Building, Database, Settings, LogOut, ShieldCheck, type LucideIcon } from "lucide-react";
import { Button } from "./ui/button";
import { UserAvatar } from "./ui/user-avatar";
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useCallback, memo, useState, useRef, useEffect, useMemo } from "react";
import { signOut } from "next-auth/react";
import { useSessionContext } from "@/app/context/SessionContext";
import { cn } from "@/lib/utils";
import { DEFAULT_GROUP_ID, MENU_GROUPS, flatMenuItems, groupHomeHref, groupIdForPath, sectionHeadingAt, siteNameFor, visibleItems } from "@/app/home/menu-groups";


interface NavbarProps {
    isHome?: boolean;
    title?: string;
    children?: React.ReactNode;
    pagelock?: boolean;
    /** กลุ่มที่หน้านี้แสดงอยู่ (it / ops / finance) — /home ส่งมาจาก ?group, หน้าอื่นดูจาก path */
    group?: string;
}

/** กลุ่มล่าสุดที่เปิด — หน้ากลาง (/settings, /u) ใช้เมนูและปุ่มย้อนกลับของกลุ่มนี้ */
const LAST_GROUP_KEY = 'menait:last-group';


const COMPONENT_ADMIN = [
    { title: 'แดชบอร์ด', href: '/dashboard', style: 'font-semibold text-brand-600 bg-mint-400/10', icon: LayoutDashboard },
    { title: 'ผู้สร้าง', href: '/builder', style: 'font-semibold text-brand-600 bg-mint-400/10', icon: Building },
    { title: 'ฐานข้อมูล', href: '/master', style: 'font-semibold text-brand-600 bg-mint-400/10', icon: Database },
    { title: 'จัดการทบทวนสิทธิ์ (IT)', href: '/access-review/admin', style: 'font-semibold text-brand-600 bg-mint-400/10', icon: ShieldCheck },
] as const;

/** แถวเมนูในเมนูผู้ใช้ — ไอคอนเล็ก + ชื่อ, หน้าปัจจุบันเน้นด้วยพื้น brand อ่อน */
function MenuRow({ icon: Icon, title, active, onClick }: { icon: LucideIcon; title: string; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            className={cn(
                'w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm cursor-pointer transition-colors group/item',
                active ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-700 hover:bg-gray-100'
            )}
        >
            <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-brand-600' : 'text-gray-400 group-hover/item:text-brand-600')} />
            <span className="truncate">{title}</span>
        </button>
    );
}

type NavbarHeaderProps = Omit<NavbarProps, 'children'> & { className?: string };

/** Top bar (logo / back button, title, user menu). Rendered by <Navbar>, or on its own inside a custom hero. */
export const NavbarHeader = memo(({ isHome = false, title, pagelock = false, group, className = '' }: NavbarHeaderProps) => {
    const router = useRouter();
    const { user, loading, setUser } = useSessionContext();
    const isClient = !loading;
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    // Close menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent | TouchEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, []);

    const handleNavigate = useCallback((path: string) => {
        setMenuOpen(false);
        router.push(path);
    }, [router]);

    // กลุ่มของหน้านี้: prop (/home) → path (/finance/*, /ops/*, /issue…) → กลุ่มล่าสุด (หน้ากลาง) → IT
    const pathname = usePathname();
    const pageGroupId = group ?? groupIdForPath(pathname);
    const [lastGroupId, setLastGroupId] = useState<string | null>(null);
    useEffect(() => {
        try {
            if (pageGroupId) sessionStorage.setItem(LAST_GROUP_KEY, pageGroupId);
            else setLastGroupId(sessionStorage.getItem(LAST_GROUP_KEY));
        } catch { /* storage blocked — fall back to IT */ }
    }, [pageGroupId]);
    const groupId = pageGroupId ?? lastGroupId ?? DEFAULT_GROUP_ID;
    const groupHome = groupHomeHref(groupId);
    const siteName = siteNameFor(groupId);
    // ป้ายระบบข้างชื่อหน้า — ฝั่ง Finance เป็นเขียวทั้งคู่ ป้ายนี้ช่วยแยก Advance กับเงินสดย่อย
    const moduleTag = pageGroupId !== 'finance' || !pathname || pathname.startsWith('/finance/payee-accounts') ? null
        : pathname === '/finance/petty' || pathname.startsWith('/finance/petty/') ? 'Petty Cash' : 'Advance';
    // ชื่อแท็บตามกลุ่ม (MenaFinance Service …) — ตั้งใหม่ทุกครั้งที่เปลี่ยนหน้า เพราะ metadata ของ layout ตั้งกลับเป็น MenaIT
    useEffect(() => {
        document.title = `M${siteName.slice(1)} Service`;
    }, [siteName, pathname]);
    // ไอคอนแท็บ: น้องมีนาสีเขียวในฝั่ง Finance (/mascot-finance*) — ที่เหลือใช้ตัวฟ้าเดิม
    useEffect(() => {
        const dir = groupId === 'finance' ? 'mascot-finance' : 'mascot';
        const icons: [string, string][] = [
            ['link[rel="icon"][type="image/svg+xml"]', `/${dir}.svg`],
            ['link[rel="icon"][type="image/png"], link[rel="shortcut icon"]', `/${dir}/32.png`],
            ['link[rel="apple-touch-icon"]', `/${dir}/180.png`],
        ];
        for (const [selector, href] of icons) {
            document.querySelectorAll<HTMLLinkElement>(selector).forEach(link => {
                if (link.getAttribute('href') !== href) link.setAttribute('href', href);
            });
        }
    }, [groupId]);

    // เมนู "ทั่วไป" = เฉพาะของกลุ่มนี้ (Finance เห็นแต่ Finance, IT เห็นแต่ IT)
    const navGroup = MENU_GROUPS.find(g => g.id === groupId && !g.adminOnly) ?? MENU_GROUPS.find(g => g.id === DEFAULT_GROUP_ID)!;
    const canSeeFinance = isClient && !!(user?.is_finance || user?.is_accounting || user?.is_treasury);
    const navItems = useMemo(
        () => flatMenuItems(visibleItems(navGroup.items, canSeeFinance)).filter(item => !item.href?.startsWith('http')),
        [navGroup, canSeeFinance]
    );
    // แยกเมนูตามกลุ่มย่อย (Finance: Advance | เงินสดย่อย วางคู่กันบนจอใหญ่ ไม่ต้องเลื่อน)
    const menuSections = useMemo(() => {
        const out: { heading: string | null; items: typeof navItems }[] = [];
        navItems.forEach((item, index) => {
            const heading = sectionHeadingAt(navItems, index);
            if (heading || !out.length) out.push({ heading, items: [] });
            out[out.length - 1].items.push(item);
        });
        return out;
    }, [navItems]);
    const isActive = (href: string) => href.split('?')[0] === pathname && (!isHome || href === groupHome);
    const fullName = isClient ? `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim() : '';
    // รายละเอียดโปรไฟล์ในเมนูผู้ใช้ — แสดงเฉพาะช่องที่มีค่า
    const profileRows = (isClient && user ? [
        ['รหัสพนักงาน', user.employee_id],
        ['ชื่อผู้ใช้', user.username],
        ['แผนก', user.department_th || user.department],
        ['ฝ่าย', user.division?.division_th],
        ['สาขา', user.site],
    ] : []).filter((row): row is [string, string] => Boolean(row[1]));
    // เครื่องมือแอดมินอยู่ใต้ IT Service
    const showAdmin = isClient && user?.role === 'a' && navGroup.id === DEFAULT_GROUP_ID;

    // Back lands on this group's Home (/home?group=…), not the IT one
    const handleGoHome = useCallback(() => {
        router.push(groupHome);
    }, [router, groupHome]);

    // ออกจากระบบแล้วเข้าใหม่ → กลับหน้าหลักของกลุ่มเดิม (Finance ไม่เด้งไป IT)
    const loginHref = groupId === DEFAULT_GROUP_ID ? '/login' : `/login?next=${encodeURIComponent(groupHome)}`;
    const handleLogout = useCallback(async () => {
        try {
            setMenuOpen(false);
            setUser(null); // Clear JWT cookie via API
            sessionStorage.clear();
            if ('caches' in window) {
                const cacheNames = await caches.keys();
                await Promise.all(cacheNames.map(name => caches.delete(name)));
            }
            await signOut({ redirect: false });
            router.push(loginHref);
        } catch (error) {
            console.error('Logout error:', error);
            router.push(loginHref);
        }
    }, [router, setUser, loginHref]);

    return (
                <header className={cn('relative z-20 px-4 sm:px-6 lg:px-8', isHome ? 'pt-2 sm:pt-6 pb-2 animate-fade-in-down' : 'pt-3 sm:pt-6 pb-3', className)}>
                    <div className={`${isHome ? 'max-w-full sm:mx-10' : 'w-full'} flex items-center ${pagelock ? 'justify-end' : 'justify-between'}`}>

                        {isHome ? (
                            <div className="flex items-center gap-3 my-3">
                                <div className="w-14 h-12 rounded-2xl flex items-center justify-center bg-white/90 shadow-soft">
                                    <img alt="MENA" className="w-16 h-8 drop-shadow-sm" src="/mena.png" />
                                </div>
                                <div className="hidden sm:flex items-center gap-2.5 font-display font-semibold tracking-wide text-white">
                                    <span className="grid grid-cols-2 gap-1" aria-hidden="true">
                                        <i className="w-2.5 h-2.5 rounded-[4px] bg-white/95" />
                                        <i className="w-2.5 h-2.5 rounded-[4px] bg-white/95" />
                                        <i className="w-2.5 h-2.5 rounded-[4px] bg-white/95" />
                                        <i className="w-2.5 h-2.5 rounded-[4px] bg-mint-400" />
                                    </span>
                                    {siteName}
                                </div>
                            </div>
                        ) : (
                            pagelock ? null :
                                <Button
                                    onClick={handleGoHome}
                                    variant="ghost"
                                    className="text-white hover:text-white cursor-pointer hover:bg-white/20 rounded-xl h-10 w-auto px-3 sm:h-11 sm:px-4 transition-all duration-300 hover:scale-105 flex items-center gap-2"
                                >
                                    <ArrowLeft className="w-5 h-5" />
                                    <span className="text-sm font-medium">ย้อนกลับ</span>
                                </Button>
                        )}

                        {!isHome && title && (
                            <div className="absolute left-1/2 -translate-x-2/5 sm:-translate-x-1/2 flex items-center gap-2 sm:gap-3">
                                {moduleTag && (
                                    <span className="shrink-0 rounded-md border border-white/50 bg-white/10 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-semibold tracking-wide text-white">{moduleTag}</span>
                                )}
                                <span className="text-white font-bold text-xs sm:text-lg text-center block">{title}</span>
                            </div>
                        )}

                        <div className="flex items-center gap-2 sm:gap-4">

                            {isHome && (
                                <button className="hidden relative p-2 sm:p-3 bg-white/10 backdrop-blur-sm rounded-xl hover:bg-white/20 transition-all duration-300 hover:scale-105">
                                    <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                                    <span className="absolute -top-1 -right-1 w-4 h-4 sm:w-5 sm:h-5 bg-rose-500 rounded-full text-[10px] sm:text-xs text-white flex items-center justify-center font-medium animate-pulse">
                                        5
                                    </span>
                                </button>
                            )}
                            {/* NavigationMenu - click on mobile, hover on desktop */}
                            <div ref={menuRef} className={`relative ${pagelock ? '' : 'group'}`}>
                                <div
                                    onClick={() => !pagelock && setMenuOpen(prev => !prev)}
                                    className="flex items-center gap-2 sm:gap-3 p-1.5 sm:px-4 sm:py-2 bg-white/10 backdrop-blur-sm rounded-xl cursor-pointer hover:bg-white/20 transition-all duration-300 hover:scale-105"
                                >
                                    {isClient && user ? (
                                        <UserAvatar
                                            imageUrl={user.image_url}
                                            name={`${user.firstname ?? ''} ${user.lastname ?? ''}`}
                                            email={user.username}
                                            className="w-8 h-8 sm:w-10 sm:h-10 ring-2 ring-white/30"
                                            fallbackClassName="bg-mint-400 text-brand-600"
                                            textClassName="text-xs sm:text-sm font-bold"
                                        />
                                    ) : (
                                        <div className="w-8 h-8 sm:w-10 sm:h-10 bg-mint-400 rounded-full flex items-center justify-center">
                                            <User className="w-4 h-4 sm:w-5 sm:h-5 text-brand-600" />
                                        </div>
                                    )}
                                    <div className="hidden sm:block">
                                        <p className="text-white font-semibold text-sm">
                                            {isClient ? user?.username : ''}
                                        </p>
                                        <p className="text-white/70 text-xs">
                                            {isClient ? user?.department : ''}
                                        </p>
                                    </div>
                                    <ChevronDown className={`w-4 h-4 text-white/70 transition-transform duration-300 sm:group-hover:rotate-180 ${menuOpen ? 'rotate-180' : ''}`} />
                                </div>

                                {/* Dropdown Menu — โปรไฟล์ · เมนูของกลุ่มนี้ (รายการเดียวอ่านง่าย) · ตั้งค่า/ออกจากระบบ */}
                                <div className={`absolute right-0 top-full pt-2 transition-all duration-300 transform z-50 ${menuOpen ? 'opacity-100 visible translate-y-0' : 'opacity-0 invisible translate-y-2'} ${!menuOpen ? 'sm:group-hover:opacity-100 sm:group-hover:visible sm:group-hover:translate-y-0' : ''}`}>
                                    <div className={`bg-white rounded-2xl shadow-2xl border border-gray-200 w-[calc(100vw-2rem)] ${menuSections.length > 1 ? 'sm:w-[34rem]' : 'sm:w-[24rem]'} max-h-[80vh] overflow-y-auto text-left`}>

                                        {/* Profile */}
                                        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
                                            <UserAvatar
                                                imageUrl={isClient ? user?.image_url : null}
                                                name={fullName}
                                                email={isClient ? user?.username : ''}
                                                className="w-12 h-12 shrink-0"
                                                fallbackClassName="bg-brand-600 text-white"
                                                textClassName="text-sm font-semibold"
                                            />
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-gray-900 truncate">{fullName || '-'}</p>
                                                {isClient && user?.position && <p className="text-xs text-gray-500 truncate">{user.position}</p>}
                                            </div>
                                        </div>
                                        {profileRows.length > 0 && (
                                            <dl className="mx-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5 text-xs">
                                                {profileRows.map(([label, value]) => (
                                                    <div key={label} className="min-w-0">
                                                        <dt className="text-[11px] text-gray-500">{label}</dt>
                                                        <dd className="text-gray-800 font-medium truncate" title={value}>{value}</dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        )}

                                        {/* Menu of this group */}
                                        <nav className="border-t border-gray-100 px-2 py-2">
                                            <p className="px-2 pt-1 pb-1 text-[11px] font-semibold text-gray-400">{navGroup.label}</p>
                                            <MenuRow icon={HomeIcon} title="หน้าหลัก" active={isActive(groupHome)} onClick={() => handleNavigate(groupHome)} />
                                            <div className={cn('grid gap-x-2', menuSections.length > 1 && 'sm:grid-cols-2')}>
                                                {menuSections.map(section => (
                                                    <div key={section.heading ?? 'main'} className="min-w-0">
                                                        {section.heading && <p className="px-2 pt-2.5 pb-1 text-[11px] font-semibold text-gray-400 truncate">{section.heading}</p>}
                                                        {section.items.map(item => (
                                                            <MenuRow key={item.href} icon={item.icon} title={item.title} active={isActive(item.href!)} onClick={() => handleNavigate(item.href!)} />
                                                        ))}
                                                    </div>
                                                ))}
                                            </div>
                                            {showAdmin && (
                                                <>
                                                    <p className="px-2 pt-2.5 pb-1 text-[11px] font-semibold text-gray-400">ระบบจัดการ</p>
                                                    {COMPONENT_ADMIN.map(item => (
                                                        <MenuRow key={item.href} icon={item.icon} title={item.title} active={item.href === pathname} onClick={() => handleNavigate(item.href)} />
                                                    ))}
                                                </>
                                            )}
                                        </nav>

                                        {/* Settings / logout */}
                                        <div className="grid grid-cols-2 gap-1 border-t border-gray-100 p-2">
                                            <button
                                                onClick={() => handleNavigate('/settings/' + (isClient ? user?.employee_id : ''))}
                                                className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer transition-colors"
                                            >
                                                <Settings className="w-4 h-4 text-gray-500" />
                                                ตั้งค่า
                                            </button>
                                            <button
                                                onClick={handleLogout}
                                                className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                            >
                                                <LogOut className="w-4 h-4" />
                                                ออกจากระบบ
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </header>
    );
});
NavbarHeader.displayName = 'NavbarHeader';

// rerender-memo: Memoize Navbar to avoid unnecessary re-renders
export const Navbar: React.FC<NavbarProps> = memo(({ children, isHome = false, title, pagelock = false }) => (
    <div className="relative h-screen flex flex-col overflow-hidden v2-shell">
        <div aria-hidden="true" className="v2-orb w-72 h-72 sm:w-96 sm:h-96 -right-32 -top-36 sm:-right-40 sm:-top-44 opacity-90" />
        <div aria-hidden="true" className="absolute w-64 h-64 rounded-full bg-white/10 -left-24 top-40 pointer-events-none" />
        <div className="relative shrink-0 z-20">
            <NavbarHeader isHome={isHome} title={title} pagelock={pagelock} />
        </div>
        <div className="relative z-10 flex-1 min-h-0 flex flex-col">
            {children}
        </div>
    </div>
));
Navbar.displayName = 'Navbar';