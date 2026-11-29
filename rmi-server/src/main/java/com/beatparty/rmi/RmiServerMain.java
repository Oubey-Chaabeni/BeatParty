package com.beatparty.rmi;

import com.beatparty.common.rmi.ClubService;

import java.rmi.registry.LocateRegistry;
import java.rmi.registry.Registry;
import java.rmi.server.UnicastRemoteObject;

public class RmiServerMain {

    public static final int RMI_PORT = 1099;
    public static final String SERVICE_NAME = "ClubService";

    public static void main(String[] args) {
        JmsEventPublisher publisher = new JmsEventPublisher();
        ClubService service = null;
        try {
            publisher.init();

            service = new ClubServiceImpl(publisher);
            Registry registry = LocateRegistry.createRegistry(RMI_PORT);
            registry.rebind(SERVICE_NAME, service);

            System.out.println("==========================================");
            System.out.println(" Beat Party RMI Server running on :" + RMI_PORT);
            System.out.println(" Bound service: " + SERVICE_NAME + " (export port 1100)");
            System.out.println("==========================================");

            Runtime.getRuntime().addShutdownHook(new Thread(publisher::close));
            Thread.currentThread().join();
        } catch (Exception e) {
            System.err.println("[RMI] Fatal server error: " + e.getMessage());
            e.printStackTrace();
            if (service != null) {
                try {
                    UnicastRemoteObject.unexportObject(service, true);
                } catch (Exception ignored) {}
            }
            publisher.close();
            System.exit(1);
        }
    }
}
