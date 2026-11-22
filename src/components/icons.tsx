// Central icon set (lucide). Phosphor-style `weight` prop is translated:
// "fill" -> fill="currentColor", "bold" -> thicker stroke.
import React from "react";
import {
  Activity, AppWindow, Bed, Bike, Dumbbell, Footprints, HeartPulse as LHeartPulse, PersonStanding, Scale, Waves, ArrowLeft as LArrowLeft, ArrowLeftRight, ArrowRight as LArrowRight, ArrowUpDown,
  ArrowUp as LArrowUp, BarChart3, Bell as LBell, BellRing, Bitcoin, Bold, BookOpen as LBookOpen, Bookmark, Brackets,
  Brain as LBrain, Calendar, CalendarCheck as LCalendarCheck, CalendarDays, ChartLine as LChartLine,
  Check as LCheck, ChevronDown, ChevronLeft, ChevronRight, Circle as LCircle, CircleAlert,
  CircleCheck, CircleDollarSign, CirclePlus, Code as LCode, Coffee as LCoffee, Columns2, Contrast,
  CornerDownLeft, CornerUpRight, Cpu as LCpu, Database as LDatabase, Diamond as LDiamond, DollarSign, Download,
  Ellipsis, Eye as LEye, FileText as LFileText, Flag as LFlag, Flame as LFlame,
  FolderPlus as LFolderPlus, Funnel, FunnelX as LFunnelX, Gauge as LGauge, HardDrive, Heading, Inbox, Italic,
  Kanban as LKanban, Keyboard as LKeyboard, Landmark, Languages, Layers, LayoutGrid, Link, List, Lock as LLock,
  ListChecks as LListChecks, Minimize2, Minus as LMinus, Monitor, Moon as LMoon, MoreHorizontal,
  Notebook as LNotebook, NotebookPen, Palette as LPalette, PanelLeft, Pause as LPause, Pencil,
  Pin, Play as LPlay, Plug, Plus as LPlus, RefreshCw, Repeat as LRepeat, Rocket as LRocket, RotateCcw, Search,
  Settings, Share, Smartphone, Sparkles, Square, SquareArrowOutUpRight, SquareCheck, SquareCheckBig, SquareTerminal,
  Star as LStar, Sun as LSun, Sunrise, Target as LTarget, Timer as LTimer, Trash2, TrendingDown,
  TrendingUp, TriangleAlert, Trophy as LTrophy, Unlink, Upload, User as LUser, Users, Phone as LPhone, MessageCircle, Gift as LGift, Mail,
  Wallet as LWallet, Waypoints, WifiOff, Workflow, X as LX, ZoomIn, ZoomOut,
  type LucideIcon, type LucideProps,
  ReceiptText as LReceiptText, ShieldCheck as LShieldCheck, Car as LCar, IdCard as LIdCard, FileSignature as LFileSignature, Hourglass as LHourglass, CalendarClock as LCalendarClock,
} from "lucide-react";

type PhosphorWeight = "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
export type IconProps = LucideProps & { weight?: PhosphorWeight };
export type Icon = (props: IconProps) => React.ReactElement | null;

function wrap(C: LucideIcon): Icon {
  return function Icon({ weight, strokeWidth, fill, ...props }: IconProps) {
    const filled = weight === "fill";
    return (
      <C
        fill={filled ? "currentColor" : (fill ?? "none")}
        strokeWidth={strokeWidth ?? (weight === "bold" ? 2.5 : filled ? 1.5 : undefined)}
        {...props}
      />
    );
  };
}

export const ArrowBendUpRight = wrap(CornerUpRight);
export const ArrowCounterClockwise = wrap(RotateCcw);
export const ArrowElbowDownLeft = wrap(CornerDownLeft);
export const ArrowLeft = wrap(LArrowLeft);
export const ArrowRight = wrap(LArrowRight);
export const ArrowUp = wrap(LArrowUp);
export const ArrowSquareOut = wrap(SquareArrowOutUpRight);
export const ArrowsClockwise = wrap(RefreshCw);
export const ArrowsLeftRight = wrap(ArrowLeftRight);
export const Bank = wrap(Landmark);
export const Bell = wrap(LBell);
export const BellRinging = wrap(BellRing);
export const BookOpen = wrap(LBookOpen);
export const HeartPulse = wrap(LHeartPulse);
export const BedIcon = wrap(Bed);
export const BikeIcon = wrap(Bike);
export const DumbbellIcon = wrap(Dumbbell);
export const FootprintsIcon = wrap(Footprints);
export const PersonIcon = wrap(PersonStanding);
export const ScaleIcon = wrap(Scale);
export const WavesIcon = wrap(Waves);
export const BookmarkSimple = wrap(Bookmark);
export const BracketsSquare = wrap(Brackets);
export const Brain = wrap(LBrain);
export const Browsers = wrap(AppWindow);
export const CalendarBlank = wrap(Calendar);
export const CalendarCheck = wrap(LCalendarCheck);
export const CalendarDots = wrap(CalendarDays);
export const CaretDown = wrap(ChevronDown);
export const CaretLeft = wrap(ChevronLeft);
export const CaretRight = wrap(ChevronRight);
export const ChartBar = wrap(BarChart3);
export const ChartLine = wrap(LChartLine);
export const ChartLineUp = wrap(TrendingUp);
export const Check = wrap(LCheck);
export const CheckCircle = wrap(CircleCheck);
export const CheckSquare = wrap(SquareCheck);
export const CheckSquareOffset = wrap(SquareCheckBig);
export const Circle = wrap(LCircle);
export const CircleHalf = wrap(Contrast);
export const Code = wrap(LCode);
export const Coffee = wrap(LCoffee);
export const Columns = wrap(Columns2);
export const CornersIn = wrap(Minimize2);
export const Cpu = wrap(LCpu);
export const CurrencyBtc = wrap(Bitcoin);
export const CurrencyCircleDollar = wrap(CircleDollarSign);
export const Database = wrap(LDatabase);
export const Desktop = wrap(Monitor);
export const DeviceMobile = wrap(Smartphone);
export const Diamond = wrap(LDiamond);
export const DotsThree = wrap(MoreHorizontal);
export const DotsThreeOutline = wrap(Ellipsis);
export const DownloadSimple = wrap(Download);
export const Export = wrap(Share);
export const Eye = wrap(LEye);
export const FileMd = wrap(LFileText);
export const FileText = wrap(LFileText);
export const Flag = wrap(LFlag);
export const Flame = wrap(LFlame);
export const FolderPlus = wrap(LFolderPlus);
export const FunnelSimple = wrap(Funnel);
export const FunnelX = wrap(LFunnelX);
export const Gauge = wrap(LGauge);
export const GearSix = wrap(Settings);
export const Graph = wrap(Waypoints);
export const GridFour = wrap(LayoutGrid);
export const HardDrives = wrap(HardDrive);
export const Kanban = wrap(LKanban);
export const Lock = wrap(LLock);
export const Keyboard = wrap(LKeyboard);
export const LinkBreak = wrap(Unlink);
export const LinkSimple = wrap(Link);
export const ListBullets = wrap(List);
export const ListChecks = wrap(LListChecks);
export const MagnifyingGlass = wrap(Search);
export const MagnifyingGlassMinus = wrap(ZoomOut);
export const MagnifyingGlassPlus = wrap(ZoomIn);
export const Minus = wrap(LMinus);
export const Moon = wrap(LMoon);
export const NotePencil = wrap(NotebookPen);
export const Notebook = wrap(LNotebook);
export const Palette = wrap(LPalette);
export const Pause = wrap(LPause);
export const PencilSimple = wrap(Pencil);
export const Play = wrap(LPlay);
export const Plugs = wrap(Plug);
export const Plus = wrap(LPlus);
export const PlusCircle = wrap(CirclePlus);
export const Pulse = wrap(Activity);
export const PushPin = wrap(Pin);
export const Repeat = wrap(LRepeat);
export const Rocket = wrap(LRocket);
export const SidebarSimple = wrap(PanelLeft);
export const Sparkle = wrap(Sparkles);
export const Stack = wrap(Layers);
export const Star = wrap(LStar);
export const Sun = wrap(LSun);
export const SunHorizon = wrap(Sunrise);
export const Target = wrap(LTarget);
export const TextB = wrap(Bold);
export const TextH = wrap(Heading);
export const TextItalic = wrap(Italic);
export const Timer = wrap(LTimer);
export const Translate = wrap(Languages);
export const Trash = wrap(Trash2);
export const Tray = wrap(Inbox);
export const TreeStructure = wrap(Workflow);
export const TrendDown = wrap(TrendingDown);
export const TrendUp = wrap(TrendingUp);
export const Trophy = wrap(LTrophy);
export const UploadSimple = wrap(Upload);
export const User = wrap(LUser);
export const UsersThree = wrap(Users);
export const Phone = wrap(LPhone);
export const ChatCircle = wrap(MessageCircle);
export const Gift = wrap(LGift);
export const Envelope = wrap(Mail);
export const Wallet = wrap(LWallet);
export const Warning = wrap(TriangleAlert);
export const WarningCircle = wrap(CircleAlert);
export const WifiSlash = wrap(WifiOff);
export const X = wrap(LX);
export const ArrowsDownUp = wrap(ArrowUpDown);
export const CurrencyDollar = wrap(DollarSign);
export const TerminalWindow = wrap(SquareTerminal);
export const Stop = wrap(Square);
export const ShieldCheck = wrap(LShieldCheck);
export const Car = wrap(LCar);
export const IdCard = wrap(LIdCard);
export const FileSignature = wrap(LFileSignature);
export const Hourglass = wrap(LHourglass);
export const CalendarClock = wrap(LCalendarClock);
export const ReceiptText = wrap(LReceiptText);
