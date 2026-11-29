package com.beatparty.socket;

import com.beatparty.common.rmi.ClubService;

import java.rmi.registry.LocateRegistry;
import java.rmi.registry.Registry;

public class RmiClientHelper {

    private final String host;
    private final int port;
    private volatile ClubService cachedService;

    public RmiClientHelper(String host, int port) {
        this.host = host;
        this.port = port;
    }

    public synchronized ClubService getService() {
        if (cachedService != null) {
            return cachedService;
        }
        try {
            Registry registry = LocateRegistry.getRegistry(host, port);
            cachedService = (ClubService) registry.lookup("ClubService");
            System.out.println("[Socket->RMI] Connected to ClubService on " + host + ":" + port);
        } catch (Exception e) {
            cachedService = null;
        }
        return cachedService;
    }

    public synchronized void invalidate() {
        cachedService = null;
    }
}
