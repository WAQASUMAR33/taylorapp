"use client";

import { useState, useEffect } from "react";
import { Drawer, IconButton, useMediaQuery } from "@mui/material";
import { Menu as MenuIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import "./grace-responsive.css";
import Sidebar from "./Sidebar";
import Header from "./Header";
import { Box, CssBaseline } from "@mui/material";

const DRAWER_WIDTH = 260;
const COLLAPSED_WIDTH = 72;

export default function DashboardLayout({ children }) {
    const [collapsed, setCollapsed] = useState(false);
    const sidebarWidth = collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;

    const narrow = useMediaQuery("(max-width: 1199px)");
    const [open, show] = useState(false);
    const path = usePathname();
    useEffect(() => { show(false); }, [path, narrow]);
    const navigation = <Sidebar collapsed={narrow ? false : collapsed}
        setCollapsed={narrow ? () => show(false) : setCollapsed}
        drawerWidth={DRAWER_WIDTH} collapsedDrawerWidth={COLLAPSED_WIDTH} />;
    return (
        <>
            <CssBaseline />

            {narrow ? (
                <Drawer open={open} onClose={() => show(false)}
                    ModalProps={{keepMounted:true}}
                    sx={{"& .MuiDrawer-paper":{width:260,maxWidth:"92vw"},
                         "& nav":{position:"relative",height:"100%",maxWidth:"100%"},
                         "& .MuiListItemButton-root":{minHeight:44}}}>
                    <div style={{height:"100%"}} onClick={e => {
                        if(e.target.closest("a[href]")) show(false);
                    }}>{navigation}</div>
                </Drawer>
            ) : navigation}
            <Box className="grace-shell"
                sx={{
                    marginLeft: `${sidebarWidth}px`,
                    width: `calc(100% - ${sidebarWidth}px)`,
                    minHeight: '100vh',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'margin-left 0.2s ease, width 0.2s ease',
                    bgcolor: '#f5f6fa',
                    overflow: 'hidden',
                }}
            >
                {/* Sticky header */}
                <Box sx={{ position: 'sticky', top: 0, zIndex: 100, flexShrink: 0 }}>
                    <div className="grace-bar">
                        <IconButton className="grace-menu" aria-label="Open navigation"
                            aria-expanded={open} onClick={() => show(true)}>
                            <MenuIcon size={23} />
                        </IconButton>
                        <Header />
                    </div>
                </Box>

                {/* Full-width, full-height page content */}
                <Box
                    component="main"
                    sx={{
                        flexGrow: 1,
                        width: '100%',
                        overflowX: 'hidden',
                        overflowY: 'auto',
                    }}
                >
                    {children}
                </Box>
            </Box>
        </>
    );
}
