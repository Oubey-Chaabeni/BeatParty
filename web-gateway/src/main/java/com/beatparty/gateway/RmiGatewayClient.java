package com.beatparty.gateway;

import com.beatparty.common.rmi.ClubService;

import java.rmi.RemoteException;
import java.rmi.registry.LocateRegistry;
import java.rmi.registry.Registry;

public class RmiGatewayClient {

    private final String host;
    private final int port;
    private volatile ClubService stub;

    public RmiGatewayClient(String host, int port) {
        this.host = host;
        this.port = port;
    }

    public synchronized ClubService getService() throws RemoteException {
        if (stub != null) {
            return stub;
        }
        try {
            Registry registry = LocateRegistry.getRegistry(host, port);
            stub = (ClubService) registry.lookup("ClubService");
            System.out.println("[Gateway->RMI] Connected to ClubService on " + host + ":" + port);
            return stub;
        } catch (Exception e) {
            stub = null;
            throw new RemoteException("RMI ClubService unavailable on " + host + ":" + port, e);
        }
    }

    public synchronized void invalidate() {
        stub = null;
    }
}
